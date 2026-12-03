const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function loadLocale(locale) {
  return JSON.parse(fs.readFileSync(`${__dirname}/_locales/${locale}/messages.json`, 'utf8'));
}

function createI18nMock(locale) {
  const catalog = loadLocale(locale);
  const uiLangMap = { en: 'en-US', zh_CN: 'zh-CN', zh_TW: 'zh-TW', ja: 'ja' };
  return {
    getUILanguage: () => uiLangMap[locale] || locale,
    getMessage: (key, substitutions = []) => {
      const entry = catalog[key];
      if (!entry) return '';
      let msg = entry.message;
      const list = Array.isArray(substitutions) ? substitutions : [substitutions];
      if (entry.placeholders) {
        for (const [name, def] of Object.entries(entry.placeholders)) {
          const idx = Number(String(def.content).replace('$', '')) - 1;
          const val = list[idx] ?? '';
          msg = msg.replace(new RegExp(`\\$${name}\\$`, 'gi'), String(val));
        }
      }
      return msg;
    }
  };
}

function setupOptions(locale = 'zh_CN') {
  const html = fs.readFileSync(`${__dirname}/options.html`, 'utf8');
  const makeNode = (id = '', extra = {}) => ({
    id,
    value: '',
    type: id === 'apiKey' ? 'password' : 'text',
    textContent: '',
    placeholder: '',
    className: '',
    hidden: false,
    disabled: false,
    dataset: {},
    style: {},
    children: [],
    listeners: {},
    classList: {
      classes: new Set(),
      toggle(name, force) { force ? this.classes.add(name) : this.classes.delete(name); }
    },
    setAttribute(k, v) { this[k] = v; },
    getAttribute(k) { return this[k]; },
    append(...items) { this.children.push(...items); },
    appendChild(item) { this.children.push(item); },
    replaceChildren(...items) { this.children = [...items]; },
    querySelectorAll() { return []; },
    addEventListener(type, cb) { this.listeners[type] = cb; }
  });

  const nodes = Object.fromEntries(
    [...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, makeNode(id)])
  );
  const i18nNodes = [...html.matchAll(/data-i18n="([^"]+)"/g)].map(([, key]) => {
    const node = makeNode();
    node['data-i18n'] = key;
    return node;
  });

  const storageData = { aiConfig: {}, aiProviderConfigs: {}, settings: {} };
  const docEl = { lang: '' };
  const doc = {
    documentElement: docEl,
    title: '',
    getElementById: (id) => nodes[id] || makeNode(id),
    createElement: () => makeNode(),
    querySelectorAll: (sel) => {
      if (sel === '[data-i18n]') return i18nNodes;
      if (sel === '.nav-btn') return [];
      return [];
    }
  };
  nodes.providerGrid.querySelectorAll = (sel) => {
    if (sel === '.provider-card') return nodes.providerGrid.children;
    return [];
  };

  const ctx = vm.createContext({
    URL,
    window: { confirm: () => true },
    document: doc,
    chrome: {
      i18n: createI18nMock(locale),
      runtime: {
        getManifest: () => ({ version: '0.5.0' }),
        sendMessage: async () => ({ ok: true, items: [], jobs: [] })
      },
      storage: {
        local: {
          get: async (keys) => Object.fromEntries(keys.map((k) => [k, storageData[k]])),
          set: async (vals) => Object.assign(storageData, vals)
        }
      },
      permissions: { request: async () => true }
    },
    setInterval: () => 1,
    clearInterval: () => {}
  });
  vm.runInContext(fs.readFileSync(`${__dirname}/options.js`, 'utf8'), ctx);
  return { nodes, i18nNodes, doc, storageData, ctx };
}

test('all _locales/*/messages.json files have identical key sets', () => {
  const locales = ['en', 'zh_CN', 'zh_TW', 'ja'];
  const catalogs = Object.fromEntries(locales.map((l) => [l, loadLocale(l)]));
  const baseKeys = Object.keys(catalogs.en).sort();
  for (const l of locales) {
    assert.deepEqual(Object.keys(catalogs[l]).sort(), baseKeys, `locale ${l} keys mismatch`);
    for (const key of baseKeys) {
      assert.ok(catalogs[l][key].message.length > 0, `empty message for ${l}.${key}`);
    }
  }
});

test('options.html orders AI setup fields as URL -> API Key -> Model -> Target Language', () => {
  const html = fs.readFileSync(`${__dirname}/options.html`, 'utf8');
  const urlIdx = html.indexOf('id="baseUrl"');
  const keyIdx = html.indexOf('id="apiKey"');
  const modelIdx = html.indexOf('id="model"');
  const langIdx = html.indexOf('id="targetLang"');
  assert.ok(urlIdx > 0 && keyIdx > 0 && modelIdx > 0 && langIdx > 0);
  assert.ok(urlIdx < keyIdx, 'Base URL must appear before API Key');
  assert.ok(keyIdx < modelIdx, 'API Key must appear before Model');
  assert.ok(modelIdx < langIdx, 'Model must appear before Target Language');
});

test('options.js validates in order: Base URL -> API Key -> Model', async () => {
  const { nodes } = setupOptions('en');
  await new Promise(setImmediate);

  nodes.baseUrl.value = '';
  nodes.apiKey.value = '';
  nodes.model.value = '';
  await nodes.saveConfig.listeners.click();
  assert.equal(nodes.statusMsg.textContent, 'Please enter the Base URL');

  nodes.baseUrl.value = 'https://api.deepseek.com';
  await nodes.saveConfig.listeners.click();
  assert.equal(nodes.statusMsg.textContent, 'Please enter the API Key');

  nodes.apiKey.value = 'sk-test';
  await nodes.saveConfig.listeners.click();
  assert.equal(nodes.statusMsg.textContent, 'Settings saved');
});

test('options.js renders localized UI for en, zh_CN, zh_TW, and ja', async () => {
  const cases = [
    ['en', 'VidLingo Settings', 'Base URL', 'Save', 'en'],
    ['zh_CN', 'VidLingo 设置', '接口地址', '保存配置', 'zh-Hans'],
    ['zh_TW', 'VidLingo 設定', '介面位址', '儲存設定', 'zh-Hant'],
    ['ja', 'VidLingo 設定', 'ベース URL', '保存', 'ja']
  ];
  for (const [locale, title, baseUrlLabel, saveLabel, expectedTargetLang] of cases) {
    const { i18nNodes, doc, nodes } = setupOptions(locale);
    await new Promise(setImmediate);
    assert.equal(doc.title, title);
    assert.equal(i18nNodes.find((n) => n['data-i18n'] === 'labelBaseUrl').textContent, baseUrlLabel);
    assert.equal(i18nNodes.find((n) => n['data-i18n'] === 'btnSaveConfig').textContent, saveLabel);
    assert.equal(nodes.targetLang.value, expectedTargetLang);
  }
});

test('options.js renders only DeepSeek, Gemini, OpenAI, and Custom with prefilled default URLs', async () => {
  const { nodes } = setupOptions('en');
  await new Promise(setImmediate);

  const ids = nodes.providerGrid.children.map((card) => card.dataset.provider);
  assert.deepEqual(ids, ['deepseek', 'gemini', 'openai', 'custom']);
  assert.equal(nodes.baseUrl.value, 'https://api.deepseek.com');

  nodes.providerGrid.children[1].listeners.click();
  assert.equal(nodes.baseUrl.value, 'https://generativelanguage.googleapis.com/v1beta');
  assert.equal(nodes.model.value, 'gemini-2.5-flash');

  nodes.providerGrid.children[2].listeners.click();
  assert.equal(nodes.baseUrl.value, 'https://api.openai.com/v1');
  assert.equal(nodes.model.value, 'gpt-4.1-mini');

  nodes.providerGrid.children[3].listeners.click();
  assert.equal(nodes.baseUrl.value, '');
  assert.equal(nodes.model.value, '');
});

test('switching providers clears previous inputs and remembers each provider locally', async () => {
  const { nodes, storageData } = setupOptions('en');
  await new Promise(setImmediate);

  // Fill DeepSeek fields
  nodes.apiKey.value = 'sk-deepseek-123';
  nodes.model.value = 'deepseek-reasoner';
  nodes.baseUrl.value = 'https://custom-ds.example.com';

  // Switch to OpenAI -> DeepSeek inputs must not leak into OpenAI
  nodes.providerGrid.children[2].listeners.click();
  assert.equal(nodes.apiKey.value, '');
  assert.equal(nodes.baseUrl.value, 'https://api.openai.com/v1');
  assert.equal(nodes.model.value, 'gpt-4.1-mini');

  // Fill OpenAI fields and switch to Custom
  nodes.apiKey.value = 'sk-openai-456';
  nodes.providerGrid.children[3].listeners.click();
  assert.equal(nodes.apiKey.value, '');
  assert.equal(nodes.baseUrl.value, '');
  assert.equal(nodes.model.value, '');

  // Switch back to DeepSeek -> remembered values are restored
  nodes.providerGrid.children[0].listeners.click();
  assert.equal(nodes.apiKey.value, 'sk-deepseek-123');
  assert.equal(nodes.model.value, 'deepseek-reasoner');
  assert.equal(nodes.baseUrl.value, 'https://custom-ds.example.com');

  // Switch back to OpenAI -> remembered values are restored
  nodes.providerGrid.children[2].listeners.click();
  assert.equal(nodes.apiKey.value, 'sk-openai-456');
  assert.equal(storageData.aiProviderConfigs.deepseek.apiKey, 'sk-deepseek-123');
  assert.equal(storageData.aiProviderConfigs.openai.apiKey, 'sk-openai-456');
});

test('custom.svg uses Phosphor sparkle icon', () => {
  const svg = fs.readFileSync(`${__dirname}/icons/translation-sources/custom.svg`, 'utf8');
  assert.match(svg, /viewBox="0 0 256 256"/);
  assert.match(svg, /M197\.58 129\.06/);
});

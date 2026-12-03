const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function popup(responses, language = 'zh-CN') {
  const html = fs.readFileSync(`${__dirname}/popup.html`, 'utf8');
  const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
    textContent: '', hidden: false, disabled: false, src: '', href: '',
    classList: { classes: new Set(), toggle(name, force) { force ? this.classes.add(name) : this.classes.delete(name); } },
    addEventListener(type, callback) { this[type] = callback; }
  }]));
  let calls = 0;
  let openedOptions = 0;
  const context = vm.createContext({
    navigator: { language },
    document: { documentElement: {}, getElementById: id => nodes[id] },
    chrome: {
      runtime: {
        openOptionsPage() { openedOptions++; },
        sendMessage: async message => {
          assert.equal(message.type, 'GET_LOCAL_STATUS');
          const result = responses[calls++];
          if (result instanceof Error) throw result;
          return result;
        }
      }
    }
  });
  vm.runInContext(fs.readFileSync(`${__dirname}/popup.js`, 'utf8'), context);
  await new Promise(setImmediate);
  return { nodes, calls: () => calls, openedOptions: () => openedOptions };
}

const configured = { ok: true, ai: { configured: true, provider: 'deepseek', model: 'deepseek-chat' } };

test('configured popup shows the provider, model, and configured badge and opens settings', async () => {
  const h = await popup([configured]);
  assert.equal(h.nodes.statusText.textContent, 'DeepSeek');
  assert.equal(h.nodes.statusDetail.textContent, 'deepseek-chat');
  assert.equal(h.nodes.statusBadge.textContent, '已配置');
  assert.equal(h.nodes.statusBadge.hidden, false);
  assert.equal(h.nodes.statusPlug.hidden, true);
  assert.equal(h.nodes.providerLogo.hidden, false);
  assert.equal(h.nodes.providerLogo.src, 'icons/translation-sources/deepseek.svg');
  h.nodes.openSettings.click();
  assert.equal(h.openedOptions(), 1);
});

test('unconfigured popup prompts user to configure AI provider and opens settings', async () => {
  const h = await popup([{ ok: true, ai: { configured: false, provider: 'deepseek', model: 'deepseek-chat' } }]);
  assert.equal(h.nodes.statusText.textContent, '配置 AI 服务商');
  assert.equal(h.nodes.statusDetail.textContent, '完成配置后即可使用字幕翻译');
  assert.equal(h.nodes.statusBadge.textContent, '未配置');
  assert.equal(h.nodes.openSettingsLabel.textContent, '前往设置');
  assert.equal(h.nodes.statusPlug.hidden, false);
  assert.equal(h.nodes.providerLogo.hidden, true);
  h.nodes.openSettings.click();
  assert.equal(h.openedOptions(), 1);
});

test('popup supports English copy when browser language is en-US', async () => {
  const h = await popup([{ ok: false, error: 'unavailable' }], 'en-US');
  assert.equal(h.nodes.providerHeading.textContent, 'AI Provider');
  assert.equal(h.nodes.guideLabel.textContent, 'Guide');
  assert.equal(h.nodes.guideLink.href, 'https://www.vidlingo.online/en/how-it-works');
  assert.equal(h.nodes.statusText.textContent, 'Configure AI provider');
  assert.equal(h.nodes.statusDetail.textContent, 'Set up a provider to translate subtitles');
  assert.equal(h.nodes.openSettingsLabel.textContent, 'Open settings');
});

test('popup.html includes the VidLingo header, tutorial link, provider status, and settings button', () => {
  const html = fs.readFileSync(`${__dirname}/popup.html`, 'utf8');
  assert.match(html, /icons\/icon-128\.png/);
  assert.match(html, /<span>VidLingo<\/span>/);
  assert.match(html, /查看使用教程/);
  assert.match(html, /AI 服务商/);
  assert.match(html, />设置</);
  assert.match(html, /id="providerLogo"/);
  assert.match(html, /id="statusBadge"/);
  assert.match(html, /id="statusDetail"/);
});

test('popup supports chrome.i18n across en, zh_CN, zh_TW, and ja with localized guide URLs', async () => {
  for (const [locale, uiLang, expectedGuideUrl] of [
    ['en', 'en-US', 'https://www.vidlingo.online/en/how-it-works'],
    ['zh_CN', 'zh-CN', 'https://www.vidlingo.online/zh/how-it-works'],
    ['zh_TW', 'zh-TW', 'https://www.vidlingo.online/zh/how-it-works'],
    ['ja', 'ja', 'https://www.vidlingo.online/ja/how-it-works']
  ]) {
    const catalog = JSON.parse(fs.readFileSync(`${__dirname}/_locales/${locale}/messages.json`, 'utf8'));
    const html = fs.readFileSync(`${__dirname}/popup.html`, 'utf8');
    const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
      textContent: '', hidden: false, disabled: false, src: '', href: '',
      classList: { classes: new Set(), toggle(name, force) { force ? this.classes.add(name) : this.classes.delete(name); } },
      addEventListener(type, callback) { this[type] = callback; }
    }]));
    const context = vm.createContext({
      navigator: { language: uiLang },
      document: { documentElement: {}, getElementById: id => nodes[id] },
      chrome: {
        i18n: {
          getUILanguage: () => uiLang,
          getMessage: (key) => catalog[key]?.message || ''
        },
        runtime: {
          openOptionsPage() {},
          sendMessage: async () => ({ ok: true, ai: { configured: false } })
        }
      }
    });
    vm.runInContext(fs.readFileSync(`${__dirname}/popup.js`, 'utf8'), context);
    await new Promise(setImmediate);
    assert.equal(nodes.guideLink.href, expectedGuideUrl);
    assert.equal(nodes.guideLabel.textContent, catalog.popupGuide.message);
    assert.equal(nodes.providerHeading.textContent, catalog.popupProviderHeading.message);
    assert.equal(nodes.statusText.textContent, catalog.popupConfigureProvider.message);
    assert.equal(nodes.statusDetail.textContent, catalog.popupUnconfigured.message);
    assert.equal(nodes.statusBadge.textContent, catalog.popupUnconfiguredBadge.message);
    assert.equal(nodes.openSettingsLabel.textContent, catalog.popupGoToSettings.message);
  }
});

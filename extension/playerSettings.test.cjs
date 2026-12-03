const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(`${__dirname}/contentScript.js`, 'utf8');
function extract(start, end) {
  return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
}

async function refreshEngine(status, settings = {}) {
  const nodes = new Map();
  const messages = [];
  const panel = { querySelector(selector) {
    if (!nodes.has(selector)) nodes.set(selector, { dataset: {} });
    return nodes.get(selector);
  } };
  const context = vm.createContext({
    i18n: (_key, fallback) => fallback,
    document: { getElementById: () => panel }, PLAYER_PANEL_ID: 'panel',
    DEFAULT_SUBTITLE_STYLE: {}, panelVideoId: '', panelStateRevision: 0, panelActionInProgress: false,
    chrome: {
      storage: { local: { get: async () => ({ settings, sessionToken: 'token' }) } },
      runtime: { sendMessage: async message => {
        messages.push(message.type);
        if (status instanceof Error) throw status;
        return status;
      } }
    },
    syncPanelStyleControls() {}, getVideoId: () => '', setPanelState() {}
  });
  vm.runInContext(extract('async function refreshPlayerPanel(', 'function machineTranslationStatus('), context);
  await vm.runInContext('refreshPlayerPanel()', context);
  assert.deepEqual(messages, ['GET_LOCAL_STATUS']);
  return nodes.get('[data-role="engine"]').textContent;
}

test('player settings displays the app engine and model without extension AI settings', async () => {
  assert.equal(await refreshEngine({ ok: true, ai: {
    configured: true, provider: 'deepseek', model: 'deepseek-chat'
  } }), 'DeepSeek · deepseek-chat');
});

test('current app configuration takes precedence over stale extension settings', async () => {
  assert.equal(await refreshEngine({ ok: true, ai: {
    configured: true, provider: 'mimo', model: 'mimo-v2-flash'
  } }, { aiProvider: 'openai', aiModel: 'old-model' }), 'MiMo · mimo-v2-flash');
});

test('an unconfigured app does not display an old engine', async () => {
  assert.equal(await refreshEngine({ ok: true, ai: { configured: false } }, {
    aiProvider: 'openai', aiModel: 'old-model'
  }), '未设置');
});

test('connection failure leaves cached engine available and does not reject panel refresh', async () => {
  assert.equal(await refreshEngine(new Error('offline'), {
    aiProvider: 'gemini', aiModel: 'gemini-2.5-flash'
  }), 'Gemini · gemini-2.5-flash');
});

test('player settings keeps engine and subtitle styles while removing more settings entry', () => {
  const panel = { setAttribute() {}, addEventListener() {} };
  const context = vm.createContext({
    i18n: (_key, fallback) => fallback,
    document: { getElementById: () => null, createElement: () => panel },
    PLAYER_PANEL_ID: 'panel', chrome: { runtime: { getURL: path => path } },
    panelIcon: () => '', handlePanelClick() {}, handlePanelChange() {}, handlePanelStyleInput() {}
  });
  vm.runInContext(extract('function createPlayerPanel(', 'function ensurePlayerControl('), context);
  vm.runInContext('createPlayerPanel()', context);
  assert.doesNotMatch(panel.innerHTML, /更多设置|data-action="settings"/);
  assert.match(panel.innerHTML, /data-role="engine"/);
  assert.match(panel.innerHTML, /data-action="style"/);
});

test('default subtitle style uses sourceFontSize 20 and backgroundOpacity 80', () => {
  const ctx = vm.createContext({
    chrome: { i18n: { getMessage: () => '', getUILanguage: () => 'zh-CN' } }
  });
  vm.runInContext(extract('function i18n(', 'const PARTIAL_SUBTITLE_POLL_INTERVAL_MS'), ctx);
  const style = vm.runInContext('DEFAULT_SUBTITLE_STYLE', ctx);
  assert.equal(style.sourceFontSize, 20);
  assert.equal(style.backgroundOpacity, 80);
});

test('autoTranslate defaults to true in player panel when unset and respects explicit false', async () => {
  for (const [settingVal, expectedChecked] of [[undefined, true], [false, false], [true, true]]) {
    const nodes = new Map();
    const panel = { querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, { dataset: {} });
      return nodes.get(selector);
    } };
    const settings = settingVal === undefined ? {} : { autoTranslate: settingVal };
    const context = vm.createContext({
      i18n: (_key, fallback) => fallback,
      document: { getElementById: () => panel }, PLAYER_PANEL_ID: 'panel',
      DEFAULT_SUBTITLE_STYLE: {}, panelVideoId: '', panelStateRevision: 0, panelActionInProgress: false,
      chrome: {
        storage: { local: { get: async () => ({ settings, sessionToken: 'token' }) } },
        runtime: { sendMessage: async () => ({ ok: true, ai: { configured: false } }) }
      },
      syncPanelStyleControls() {}, getVideoId: () => '', setPanelState() {}
    });
    vm.runInContext(extract('async function refreshPlayerPanel(', 'function machineTranslationStatus('), context);
    await vm.runInContext('refreshPlayerPanel()', context);
    assert.equal(nodes.get('[data-setting="autoTranslate"]').checked, expectedChecked);
  }
});

test('player panel uses chrome.i18n messages when provided', () => {
  const catalog = JSON.parse(fs.readFileSync(`${__dirname}/_locales/en/messages.json`, 'utf8'));
  const panel = { setAttribute() {}, addEventListener() {} };
  const context = vm.createContext({
    i18n: (key, fallback) => catalog[key]?.message || fallback,
    document: { getElementById: () => null, createElement: () => panel },
    PLAYER_PANEL_ID: 'panel', chrome: { runtime: { getURL: path => path } },
    panelIcon: () => '', handlePanelClick() {}, handlePanelChange() {}, handlePanelStyleInput() {}
  });
  vm.runInContext(extract('function createPlayerPanel(', 'function ensurePlayerControl('), context);
  vm.runInContext('createPlayerPanel()', context);
  assert.match(panel.innerHTML, /Generate AI Subtitles/);
  assert.match(panel.innerHTML, /Auto Translate/);
  assert.match(panel.innerHTML, /20px/);
  assert.match(panel.innerHTML, /80%/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function popup(responses, language = 'zh-CN') {
  const html = fs.readFileSync(`${__dirname}/popup.html`, 'utf8');
  const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => [id, {
    textContent: '', hidden: false, disabled: false, src: '',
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

test('configured popup shows ready status, provider, model, and opens settings', async () => {
  const h = await popup([configured]);
  assert.equal(h.nodes.state.textContent, '已就绪');
  assert.equal(h.nodes.detail.textContent, 'AI 翻译引擎已配置');
  assert.equal(h.nodes.provider.textContent, 'deepseek');
  assert.equal(h.nodes.model.textContent, 'deepseek-chat');
  assert.equal(h.nodes.engine.hidden, false);
  assert.equal(h.nodes.statusIcon.src, 'icons/popup-check.svg');
  assert.equal(h.nodes.openSettingsLabel.textContent, '打开设置');
  h.nodes.openSettings.click();
  assert.equal(h.openedOptions(), 1);
});

test('unconfigured popup prompts user to configure AI and opens settings', async () => {
  const h = await popup([{ ok: true, ai: { configured: false, provider: 'deepseek', model: 'deepseek-chat' } }]);
  assert.equal(h.nodes.state.textContent, '未配置 AI');
  assert.equal(h.nodes.engine.hidden, true);
  assert.equal(h.nodes.statusIcon.src, 'icons/popup-plugs.svg');
  assert.equal(h.nodes.openSettingsLabel.textContent, '前往配置');
  h.nodes.openSettings.click();
  assert.equal(h.openedOptions(), 1);
});

test('popup supports English copy when browser language is en-US', async () => {
  const h = await popup([{ ok: false, error: 'unavailable' }], 'en-US');
  assert.equal(h.nodes.state.textContent, 'AI not configured');
  assert.equal(h.nodes.openSettingsLabel.textContent, 'Configure AI');
});

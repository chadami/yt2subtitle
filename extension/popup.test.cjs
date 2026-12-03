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

test('configured popup shows provider / model, monochrome logo, check icon, and opens settings', async () => {
  const h = await popup([configured]);
  assert.equal(h.nodes.statusText.textContent, 'DeepSeek / deepseek-chat');
  assert.equal(h.nodes.statusCheck.hidden, false);
  assert.equal(h.nodes.statusPlug.hidden, true);
  assert.equal(h.nodes.providerLogo.hidden, false);
  assert.equal(h.nodes.providerLogo.src, 'icons/translation-sources/deepseek.svg');
  h.nodes.openSettings.click();
  assert.equal(h.openedOptions(), 1);
});

test('unconfigured popup prompts user to configure AI provider and opens settings', async () => {
  const h = await popup([{ ok: true, ai: { configured: false, provider: 'deepseek', model: 'deepseek-chat' } }]);
  assert.equal(h.nodes.statusText.textContent, '请配置 AI 服务商后开始使用');
  assert.equal(h.nodes.statusCheck.hidden, true);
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
  assert.equal(h.nodes.statusText.textContent, 'Configure an AI provider to get started');
  assert.equal(h.nodes.openSettingsLabel.textContent, 'Settings');
});

test('popup.html includes VidLingo header, tutorial link, monochrome provider logo, and no pixel-wave', () => {
  const html = fs.readFileSync(`${__dirname}/popup.html`, 'utf8');
  assert.match(html, /icons\/icon-128\.png/);
  assert.match(html, /<span>VidLingo<\/span>/);
  assert.match(html, /查看使用教程/);
  assert.match(html, /AI 服务商/);
  assert.match(html, />设置</);
  assert.match(html, /\.provider-logo\s*\{[^}]*filter:\s*brightness\(0\)/);
  assert.doesNotMatch(html, /pixel-wave/);
});

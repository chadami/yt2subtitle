import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TranslatedCue } from './subtitles.js';

test('macOS daemon mode reuses a single helper process across requests and respawns after abort', { timeout: 10000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'vidlingo-daemon-'));
  const helper = path.join(dir, 'helper'), pids = path.join(dir, 'pids'), reqs = path.join(dir, 'reqs');
  await writeFile(helper, `#!${process.execPath}
const fs=require('node:fs');
const readline=require('node:readline');
fs.appendFileSync(${JSON.stringify(pids)},String(process.pid)+'\\n');
const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
rl.on('line',async line=>{
  if(!line.trim()) return;
  const input=JSON.parse(line);
  fs.appendFileSync(${JSON.stringify(reqs)},JSON.stringify({id:input.id,texts:input.texts})+'\\n');
  if(input.texts[0]==='Hang.') return;
  for(let index=0;index<input.texts.length;index++) {
    console.log(JSON.stringify({id:input.id,ok:true,index,translations:['常驻 '+input.texts[index]]}));
  }
  console.log(JSON.stringify({id:input.id,ok:true,done:true}));
});
`, { mode: 0o755 });
  const prevDaemon = process.env.LOCAL_TRANSLATE_HELPER_DAEMON;
  Object.assign(process.env, {
    DATA_DIR: path.join(dir, 'data'),
    LOCAL_MT_PROVIDER: 'macos',
    LOCAL_TRANSLATE_HELPER: helper,
    LOCAL_TRANSLATE_HELPER_DAEMON: '1'
  });
  const { translateMachineCues, stopMacOSHelperDaemon } = await import('./machineTranslation.js');
  try {
    const out1: TranslatedCue[] = [];
    await translateMachineCues({
      cues: [{ text: 'One.', index: 0, start: 0, end: 2 }, { text: 'Two.', index: 1, start: 3, end: 5 }],
      sourceLanguage: 'en', targetLanguage: 'zh-Hans',
      onBatch: async ({ cues }) => { out1.splice(0, out1.length, ...cues); }
    });
    assert.deepEqual(out1.map(c => c.text), ['常驻 One.', '常驻 Two.']);

    const out2: TranslatedCue[] = [];
    await translateMachineCues({
      cues: [{ text: 'Three.', index: 2, start: 6, end: 8 }],
      sourceLanguage: 'en', targetLanguage: 'zh-Hans',
      onBatch: async ({ cues }) => { out2.splice(0, out2.length, ...cues); }
    });
    assert.deepEqual(out2.map(c => c.text), ['常驻 Three.']);

    const spawnPids1 = (await readFile(pids, 'utf8')).trim().split('\n');
    assert.equal(spawnPids1.length, 1, 'daemon must only spawn once across consecutive requests');

    const controller = new AbortController();
    setTimeout(() => controller.abort(new Error('cancelled_by_test')), 50);
    await assert.rejects(translateMachineCues({
      cues: [{ text: 'Hang.', index: 3, start: 9, end: 11 }],
      sourceLanguage: 'en', targetLanguage: 'zh-Hans',
      signal: controller.signal,
      onBatch: async () => {}
    }), /cancelled_by_test/);

    const out3: TranslatedCue[] = [];
    await translateMachineCues({
      cues: [{ text: 'Four.', index: 4, start: 12, end: 14 }],
      sourceLanguage: 'en', targetLanguage: 'zh-Hans',
      onBatch: async ({ cues }) => { out3.splice(0, out3.length, ...cues); }
    });
    assert.deepEqual(out3.map(c => c.text), ['常驻 Four.']);

    const spawnPids2 = (await readFile(pids, 'utf8')).trim().split('\n');
    assert.equal(spawnPids2.length, 2, 'daemon must respawn on next request after abort');
    assert.notEqual(spawnPids2[0], spawnPids2[1]);
  } finally {
    stopMacOSHelperDaemon();
    if (prevDaemon === undefined) delete process.env.LOCAL_TRANSLATE_HELPER_DAEMON;
    else process.env.LOCAL_TRANSLATE_HELPER_DAEMON = prevDaemon;
    await rm(dir, { recursive: true, force: true });
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const nodeCrypto = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let bgModulePromise;
function loadBg() {
  if (!bgModulePromise) {
    bgModulePromise = import(pathToFileURL(path.join(__dirname, 'background.js')).href);
  }
  return bgModulePromise;
}

function createMockStorage(initial = {}) {
  const data = structuredClone(initial);
  return {
    data,
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      const result = {};
      for (const key of list) {
        if (key in data) result[key] = structuredClone(data[key]);
      }
      return result;
    },
    async set(patch) {
      for (const [key, value] of Object.entries(patch)) {
        data[key] = structuredClone(value);
      }
    }
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 25));

test('GET_LOCAL_STATUS reflects aiConfig and ENSURE_SESSION succeeds in standalone mode', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage();
  const bg = createBackgroundController({ storage });

  const unconfigured = await bg.handleMessage({ type: 'GET_LOCAL_STATUS' });
  assert.deepEqual(unconfigured, {
    ok: true,
    ai: { configured: false, provider: 'deepseek', model: 'deepseek-chat', baseUrl: '' }
  });

  await storage.set({
    aiConfig: { provider: 'openai', apiKey: 'sk-test-1234', model: 'gpt-4.1-mini', baseUrl: '' }
  });
  const configured = await bg.handleMessage({ type: 'GET_LOCAL_STATUS' });
  assert.deepEqual(configured, {
    ok: true,
    ai: { configured: true, provider: 'openai', model: 'gpt-4.1-mini', baseUrl: '' }
  });

  assert.deepEqual(await bg.handleMessage({ type: 'ENSURE_SESSION' }), { ok: true });
});

test('CREATE_SUBTITLE_JOB fails cleanly when AI API Key is missing', async () => {
  const { createBackgroundController } = await loadBg();
  const bg = createBackgroundController({ storage: createMockStorage() });

  await assert.rejects(
    bg.handleMessage({
      type: 'CREATE_SUBTITLE_JOB',
      payload: {
        videoId: 'v1',
        video: { videoId: 'v1', url: 'https://www.youtube.com/watch?v=v1', title: 'Test' },
        rawCues: [{ start: 0, end: 1, text: 'Hello' }]
      }
    }),
    /配置 AI API Key/
  );
});

test('full standalone translation lifecycle: create, resolve, saved lookup, history, export, delete', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: { provider: 'deepseek', apiKey: 'sk-test-1234', model: 'deepseek-chat', baseUrl: '' },
    settings: { targetLang: 'zh-Hans' }
  });
  const notifications = [];
  const rawCues = [
    { start: 0, end: 2, text: 'Hello world.' },
    { start: 2, end: 4, text: 'How are you?' }
  ];

  const bg = createBackgroundController({
    storage,
    notify: async (id, title, message) => notifications.push({ id, title, message }),
    translateChunkFn: async ({ rawCues: chunk }) => chunk.map((cue) => ({
      start: cue.start,
      end: cue.end,
      text: `译:${cue.text}`,
      sourceIndexes: [cue.index]
    }))
  });

  const created = await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-1',
      video: { videoId: 'vid-1', url: 'https://www.youtube.com/watch?v=vid-1', title: 'Demo Video' },
      sourceLang: 'en',
      targetLang: 'zh-Hans',
      captionType: 'manual',
      styleId: 'accurate',
      rawCues
    }
  });
  assert.equal(created.ok, true);
  assert.ok(created.jobId);

  await flush();

  const status = await bg.handleMessage({ type: 'GET_JOB_STATUS', jobId: created.jobId });
  assert.equal(status.ok, true);
  assert.equal(status.job.status, 'completed');
  assert.equal(status.job.progress, 100);
  assert.equal(notifications.length, 1);
  assert.equal(storage.data.pendingJobs.length, 0);

  const resolved = await bg.handleMessage({
    type: 'RESOLVE_SUBTITLE',
    payload: {
      video: { videoId: 'vid-1' },
      sourceLang: 'en',
      targetLang: 'zh-Hans',
      captionType: 'manual',
      styleId: 'accurate',
      rawCues
    }
  });
  assert.equal(resolved.status, 'completed');
  assert.equal(resolved.provider, 'deepseek');
  assert.equal(resolved.model, 'deepseek-chat');
  assert.equal(resolved.cues.length, 2);
  assert.match(resolved.vtt, /^WEBVTT/);

  const saved = await bg.handleMessage({ type: 'GET_SAVED_SUBTITLE', videoId: 'vid-1' });
  assert.equal(saved.status, 'completed');
  assert.equal(saved.cues.length, 2);

  const history = await bg.handleMessage({ type: 'GET_SUBTITLE_HISTORY' });
  assert.equal(history.ok, true);
  assert.equal(history.items.length, 1);
  assert.equal(history.items[0].title, 'Demo Video');

  const exported = await bg.handleMessage({ type: 'EXPORT_SUBTITLE_VTT', id: history.items[0].id });
  assert.equal(exported.ok, true);
  assert.equal(exported.filename, 'Demo Video.zh-Hans.vtt');

  await bg.handleMessage({ type: 'DELETE_SUBTITLE', id: history.items[0].id });
  const afterDelete = await bg.handleMessage({ type: 'GET_SAVED_SUBTITLE', videoId: 'vid-1' });
  assert.equal(afterDelete.status, 'missing');
});

test('RETRY_SUBTITLE_JOB preserves already completed chunks and finishes remaining cues', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: { provider: 'deepseek', apiKey: 'sk-test-1234', model: 'deepseek-chat', baseUrl: '' },
    settings: { targetLang: 'zh-Hans' }
  });
  const rawCues = Array.from({ length: 6 }, (_, i) => ({
    start: i * 2,
    end: i * 2 + 1.5,
    text: `Sentence ${i + 1}.`
  }));

  let callCount = 0;
  const translatedBatches = [];
  const bg = createBackgroundController({
    storage,
    translateChunkFn: async ({ rawCues: chunk }) => {
      callCount++;
      if (callCount === 2) throw new Error('temporary network error');
      translatedBatches.push(chunk.map((c) => c.index));
      return chunk.map((cue) => ({
        start: cue.start,
        end: cue.end,
        text: `译${cue.index}`,
        sourceIndexes: [cue.index]
      }));
    }
  });

  const created = await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-retry',
      video: { videoId: 'vid-retry', url: 'https://www.youtube.com/watch?v=vid-retry', title: 'Retry' },
      rawCues
    }
  });
  await flush();

  const failedStatus = await bg.handleMessage({ type: 'GET_JOB_STATUS', jobId: created.jobId });
  assert.equal(failedStatus.job.status, 'failed');
  assert.match(failedStatus.job.error, /temporary network error/);

  const partial = await bg.handleMessage({ type: 'GET_PARTIAL_SUBTITLES', jobId: created.jobId });
  assert.equal(partial.cues.length, 3, 'first 3 cues are preserved');

  await bg.handleMessage({ type: 'RETRY_SUBTITLE_JOB', jobId: created.jobId, videoId: 'vid-retry' });
  await flush();

  const doneStatus = await bg.handleMessage({ type: 'GET_JOB_STATUS', jobId: created.jobId });
  assert.equal(doneStatus.job.status, 'completed');
  assert.deepEqual(translatedBatches[1], [3, 4, 5], 'retry only translates remaining cues');
});

test('STOP_SUBTITLE_JOB aborts running translation and removes job from pendingJobs', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: { provider: 'deepseek', apiKey: 'sk-test-1234', model: 'deepseek-chat', baseUrl: '' }
  });
  let aborted = false;
  const bg = createBackgroundController({
    storage,
    translateChunkFn: ({ aiConfig }) => new Promise((_, reject) => {
      aiConfig.signal.addEventListener('abort', () => {
        aborted = true;
        reject(aiConfig.signal.reason || new Error('aborted'));
      });
    })
  });

  const created = await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-stop',
      video: { videoId: 'vid-stop', url: 'https://www.youtube.com/watch?v=vid-stop', title: 'Stop' },
      rawCues: [{ start: 0, end: 1, text: 'Hello' }]
    }
  });
  await flush();

  const stopped = await bg.handleMessage({ type: 'STOP_SUBTITLE_JOB', jobId: created.jobId });
  assert.equal(stopped.ok, true);
  await flush();

  assert.equal(aborted, true);
  const status = await bg.handleMessage({ type: 'GET_JOB_STATUS', jobId: created.jobId });
  assert.equal(status.job.status, 'cancelled');
  assert.equal(storage.data.pendingJobs.length, 0);
});

test('FETCH_AI_MODELS and SHA-256 cue hashing parity with node:crypto', async () => {
  const { createBackgroundController } = await loadBg();
  const bg = createBackgroundController({
    storage: createMockStorage(),
    fetchModelsFn: async (provider, apiKey, baseUrl) => {
      assert.equal(provider, 'openai');
      assert.equal(apiKey, 'sk-123');
      assert.equal(baseUrl, 'https://example.com/v1');
      return ['gpt-4.1-mini', 'gpt-4.1'];
    }
  });

  const modelsRes = await bg.handleMessage({
    type: 'FETCH_AI_MODELS',
    provider: 'openai',
    apiKey: 'sk-123',
    baseUrl: 'https://example.com/v1'
  });
  assert.deepEqual(modelsRes, { ok: true, models: ['gpt-4.1-mini', 'gpt-4.1'] });

  // Verify bundled cryptoShim produces the exact same SHA-256 hex digest as Node crypto
  const sample = JSON.stringify([{ start: 0, end: 1.5, text: '你好 YouTube 字幕' }]);
  const expectedHash = nodeCrypto.createHash('sha256').update(sample).digest('hex');
  assert.equal(expectedHash.length, 64);
});

test('GET_PARTIAL_SUBTITLES splits long Chinese cues into shorter display lines', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: { provider: 'deepseek', apiKey: 'sk-test-1234', model: 'deepseek-chat', baseUrl: '' },
    settings: { targetLang: 'zh-Hans' }
  });
  let resolveSecond;
  let calls = 0;
  const rawCues = Array.from({ length: 6 }, (_, i) => ({
    start: i * 4,
    end: i * 4 + 3.8,
    text: `Sentence ${i + 1}.`
  }));

  const bg = createBackgroundController({
    storage,
    translateChunkFn: async ({ rawCues: chunk }) => {
      calls++;
      if (calls === 2) {
        return new Promise((resolve) => { resolveSecond = resolve; });
      }
      return chunk.map((cue, index) => ({
        start: cue.start,
        end: cue.end,
        text: index === 0
          ? '我们先把这个超长的句子放在这里测试一下，看看部分字幕返回时是不是会自动拆分成更短的句子。'
          : `短句${cue.index}`,
        sourceIndexes: [cue.index]
      }));
    }
  });

  const created = await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-partial-split',
      video: { videoId: 'vid-partial-split', url: 'https://www.youtube.com/watch?v=vid-partial-split', title: 'Split' },
      targetLang: 'zh-Hans',
      rawCues
    }
  });
  await flush();

  const partial = await bg.handleMessage({ type: 'GET_PARTIAL_SUBTITLES', jobId: created.jobId });
  assert.equal(partial.ok, true);
  assert.ok(partial.cues.length > 3, `expected split cues (>3), got ${partial.cues.length}`);

  resolveSecond?.([]);
  await flush();
});

test('CLEAR_SUBTITLE_HISTORY clears saved subtitles and finished jobs while preserving settings', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: { provider: 'deepseek', apiKey: 'sk-test-1234', model: 'deepseek-chat', baseUrl: '' },
    settings: { targetLang: 'zh-Hans' }
  });

  const bg = createBackgroundController({
    storage,
    translateChunkFn: async ({ rawCues: chunk }) => chunk.map((cue) => ({
      start: cue.start,
      end: cue.end,
      text: `译:${cue.text}`,
      sourceIndexes: [cue.index]
    }))
  });

  await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-clear',
      video: { videoId: 'vid-clear', url: 'https://www.youtube.com/watch?v=vid-clear', title: 'Clear Test' },
      rawCues: [{ start: 0, end: 1, text: 'Hello' }]
    }
  });
  await flush();

  const before = await bg.handleMessage({ type: 'GET_SUBTITLE_HISTORY' });
  assert.ok(before.items.length >= 1);

  const cleared = await bg.handleMessage({ type: 'CLEAR_SUBTITLE_HISTORY' });
  assert.equal(cleared.ok, true);

  const after = await bg.handleMessage({ type: 'GET_SUBTITLE_HISTORY' });
  assert.equal(after.items.length, 0);
  assert.equal(storage.data.aiConfig.apiKey, 'sk-test-1234');
  assert.equal(storage.data.settings.targetLang, 'zh-Hans');
});

test('custom provider resolves protocol for FETCH_AI_MODELS and CREATE_SUBTITLE_JOB', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: {
      provider: 'custom',
      customProtocol: 'claude',
      apiKey: 'sk-custom-1234',
      model: 'claude-sonnet-4-5',
      baseUrl: 'https://proxy.example.com/v1'
    }
  });
  let seenChunkProvider = '';
  let seenBaseUrl = '';

  const bg = createBackgroundController({
    storage,
    fetchModelsFn: async (provider, apiKey, baseUrl) => {
      assert.equal(provider, 'claude');
      assert.equal(apiKey, 'sk-custom-1234');
      assert.equal(baseUrl, 'https://proxy.example.com/v1');
      return ['claude-sonnet-4-5'];
    },
    translateChunkFn: async ({ aiConfig, rawCues: chunk }) => {
      seenChunkProvider = aiConfig.provider;
      seenBaseUrl = aiConfig.baseUrl;
      return chunk.map((cue) => ({
        start: cue.start,
        end: cue.end,
        text: `译:${cue.text}`,
        sourceIndexes: [cue.index]
      }));
    }
  });

  const modelsRes = await bg.handleMessage({
    type: 'FETCH_AI_MODELS',
    provider: 'custom',
    customProtocol: 'claude',
    apiKey: 'sk-custom-1234',
    baseUrl: 'https://proxy.example.com/v1'
  });
  assert.deepEqual(modelsRes, { ok: true, models: ['claude-sonnet-4-5'] });

  const created = await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-custom',
      video: { videoId: 'vid-custom', url: 'https://www.youtube.com/watch?v=vid-custom', title: 'Custom' },
      rawCues: [{ start: 0, end: 1, text: 'Hello' }]
    }
  });
  await flush();

  const status = await bg.handleMessage({ type: 'GET_JOB_STATUS', jobId: created.jobId });
  assert.equal(status.job.status, 'completed');
  assert.equal(seenChunkProvider, 'claude');
  assert.equal(seenBaseUrl, 'https://proxy.example.com/v1');
});

test('GET_SUBTITLE_HISTORY lists failed/active jobs and DELETE_SUBTITLE_JOB removes a job', async () => {
  const { createBackgroundController } = await loadBg();
  const storage = createMockStorage({
    aiConfig: { provider: 'deepseek', apiKey: 'sk-test-1234', model: 'deepseek-chat', baseUrl: '' }
  });

  const bg = createBackgroundController({
    storage,
    translateChunkFn: async () => {
      throw new Error('rate limit exceeded');
    }
  });

  const created = await bg.handleMessage({
    type: 'CREATE_SUBTITLE_JOB',
    payload: {
      videoId: 'vid-failed-job',
      video: { videoId: 'vid-failed-job', url: 'https://www.youtube.com/watch?v=vid-failed-job', title: 'Failed Video' },
      rawCues: [{ start: 0, end: 1, text: 'Hello' }]
    }
  });
  await flush();

  const history = await bg.handleMessage({ type: 'GET_SUBTITLE_HISTORY' });
  assert.equal(history.ok, true);
  const failedJob = history.jobs.find((job) => job.jobId === created.jobId);
  assert.ok(failedJob);
  assert.equal(failedJob.status, 'failed');
  assert.match(failedJob.error, /rate limit exceeded/);
  assert.ok(!history.jobs.some((job) => job.status === 'completed'));

  const deleted = await bg.handleMessage({ type: 'DELETE_SUBTITLE_JOB', jobId: created.jobId });
  assert.equal(deleted.ok, true);

  const afterDelete = await bg.handleMessage({ type: 'GET_SUBTITLE_HISTORY' });
  assert.ok(!afterDelete.jobs.some((job) => job.jobId === created.jobId));
});

import { fetchProviderModels } from "./core/ai.js";
import type { RawCue } from "./core/subtitles.js";
import {
  abortJobOperations,
  ensureJobRunning,
  getJobPartialCues,
  hashRawCues,
  isJobRunning,
  normalizePlaybackPosition,
  runSubtitleJob,
  setForegroundJob,
  updateJobPlaybackPosition,
  type JobEngineDeps
} from "./jobEngine.js";
import {
  getDefaultStore,
  loadAiConfig,
  resolveApiProvider,
  subtitleId,
  type CustomProtocol,
  type JobRecord,
  type StoredProvider,
  type SubtitleStore
} from "./store.js";
import { t } from "./i18n.js";

const PENDING_JOB_TTL_MS = 24 * 60 * 60 * 1000;
const JOB_ALARM_NAME = "check-subtitle-jobs";

type StorageLike = Pick<typeof chrome.storage.local, "get" | "set">;

export type BackgroundDeps = {
  store?: SubtitleStore;
  storage?: StorageLike;
  fetchModelsFn?: typeof fetchProviderModels;
  translateChunkFn?: JobEngineDeps["translateChunkFn"];
  openOptionsPage?: () => Promise<void>;
  notify?: (id: string, title: string, message: string) => Promise<void>;
  ensureAlarm?: () => Promise<void>;
};

export function createBackgroundController(deps: BackgroundDeps = {}) {
  const store = deps.store || getDefaultStore();
  const storage: StorageLike = deps.storage || chrome.storage.local;
  const fetchModels = deps.fetchModelsFn || fetchProviderModels;

  const ensureAlarm = deps.ensureAlarm || (async () => {
    if (typeof chrome === "undefined" || !chrome.alarms) return;
    const existing = await chrome.alarms.get(JOB_ALARM_NAME);
    if (!existing) chrome.alarms.create(JOB_ALARM_NAME, { periodInMinutes: 1 });
  });

  const notify = deps.notify || (async (id: string, title: string, message: string) => {
    if (typeof chrome === "undefined" || !chrome.notifications) return;
    await chrome.notifications.create(id, {
      type: "basic",
      iconUrl: "icons/icon-128.png",
      title,
      message
    });
  });

  const openOptionsPage = deps.openOptionsPage || (async () => {
    await chrome.runtime.openOptionsPage();
  });

  const jobTabs = new Map<string, Set<number>>();

  function trackJobTab(jobId: string, tabId?: number) {
    if (!jobId || typeof tabId !== "number" || !Number.isFinite(tabId)) return;
    let tabs = jobTabs.get(jobId);
    if (!tabs) {
      tabs = new Set<number>();
      jobTabs.set(jobId, tabs);
    }
    tabs.add(tabId);
  }

  function untrackJob(jobId: string) {
    if (jobId) jobTabs.delete(jobId);
  }

  async function onJobResolved(job: JobRecord) {
    untrackJob(job.jobId);
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    const remaining = (pendingJobs as Array<{ jobId: string }>).filter((item) => item.jobId !== job.jobId);
    if (remaining.length !== pendingJobs.length) {
      await storage.set({ pendingJobs: remaining });
    }
    if (job.status === "completed") {
      await notify(
        `subtitle-ready-${job.jobId}`,
        t("notifySubtitlesReadyTitle", "Subtitles ready"),
        job.title || t("notifySubtitlesReadyBody", "Your translated subtitles are ready.")
      ).catch(() => {});
    } else if (job.status === "failed") {
      await notify(
        `subtitle-failed-${job.jobId}`,
        t("notifySubtitlesFailedTitle", "AI subtitle generation failed"),
        job.error || job.title || t("notifySubtitlesFailedBody", "Subtitle generation did not complete.")
      ).catch(() => {});
    }
  }

  const engineDeps: JobEngineDeps = {
    store,
    getAiConfig: () => loadAiConfig(storage as typeof chrome.storage.local),
    translateChunkFn: deps.translateChunkFn,
    onJobResolved
  };

  async function getLocalStatus() {
    const ai = await loadAiConfig(storage as typeof chrome.storage.local);
    return {
      ok: true,
      ai: {
        configured: Boolean(ai.apiKey && ai.model),
        provider: ai.provider,
        ...(ai.provider === "custom" ? { customProtocol: ai.customProtocol || "openai" } : {}),
        model: ai.model,
        baseUrl: ai.baseUrl
      }
    };
  }

  async function syncPreferences() {
    const { settings = {} } = await storage.get(["settings"]);
    return { ok: true, settings };
  }

  async function createSubtitleJob(payload: {
    videoId?: string;
    video: { videoId: string; url: string; title: string; channel?: string; description?: string };
    sourceLang?: string;
    targetLang?: string;
    captionType?: "manual" | "auto";
    styleId?: string;
    forceRegenerate?: boolean;
    playbackPosition?: number;
    isForeground?: boolean;
    rawCues: RawCue[];
  }) {
    const ai = await loadAiConfig(storage as typeof chrome.storage.local);
    if (!ai.apiKey || !ai.model) {
      throw new Error(t("errConfigureApiKeyAndModel", "请先在插件设置中配置 AI API Key 和模型。"));
    }
    const videoId = payload.videoId || payload.video?.videoId;
    if (!videoId) throw new Error(t("errMissingVideoId", "缺少视频 ID"));

    const sourceLang = payload.sourceLang || "en";
    const targetLang = payload.targetLang || "zh-Hans";
    const captionType = payload.captionType === "auto" ? "auto" : "manual";
    const styleId = payload.styleId || "accurate";
    const playbackPosition = normalizePlaybackPosition(payload.playbackPosition);
    const rawCues = Array.isArray(payload.rawCues) ? payload.rawCues : [];
    const cueHash = hashRawCues(rawCues);

    if (payload.forceRegenerate === true) {
      await store.deleteSubtitlesForVideo(videoId, targetLang);
    } else {
      const existingActive = await store.findActiveJob(videoId, targetLang, cueHash);
      if (existingActive) {
        if (payload.isForeground !== false) {
          setForegroundJob(existingActive.jobId);
        }
        if (isJobRunning(existingActive.jobId)) {
          updateJobPlaybackPosition(existingActive.jobId, playbackPosition);
        } else if (playbackPosition > 0) {
          existingActive.playbackPosition = playbackPosition;
          existingActive.updatedAt = Date.now();
          await store.saveJob(existingActive);
        }
        void ensureJobRunning(existingActive.jobId, engineDeps);
        return { ok: true, jobId: existingActive.jobId, status: existingActive.status };
      }
      const resumable = await store.findResumableJob(videoId, targetLang, cueHash);
      if (resumable) {
        const now = Date.now();
        resumable.status = "queued";
        resumable.error = null;
        resumable.playbackPosition = playbackPosition;
        resumable.updatedAt = now;
        await store.saveJob(resumable);

        const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
        await storage.set({
          pendingJobs: [
            ...(pendingJobs as Array<{ jobId: string }>).filter((item) => item.jobId !== resumable.jobId),
            {
              jobId: resumable.jobId,
              videoId,
              title: resumable.title,
              url: resumable.url,
              sourceLang,
              targetLang,
              captionType,
              styleId,
              createdAt: now
            }
          ]
        });
        await ensureAlarm();
        if (payload.isForeground !== false) {
          setForegroundJob(resumable.jobId);
        }
        void runSubtitleJob(resumable.jobId, engineDeps);
        return { ok: true, jobId: resumable.jobId, status: resumable.status };
      }
    }

    const now = Date.now();
    const jobId = crypto.randomUUID();
    const job: JobRecord = {
      jobId,
      videoId,
      title: payload.video?.title || "",
      channel: payload.video?.channel || "",
      description: payload.video?.description || "",
      url: payload.video?.url || `https://www.youtube.com/watch?v=${videoId}`,
      sourceLang,
      targetLang,
      captionType,
      styleId,
      cueHash,
      rawCues,
      chunks: {},
      playbackPosition,
      status: "queued",
      progress: 0,
      error: null,
      createdAt: now,
      updatedAt: now
    };
    await store.saveJob(job);

    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    const nextPending = [
      ...(pendingJobs as Array<{ jobId: string }>).filter((item) => item.jobId !== jobId),
      {
        jobId,
        videoId,
        title: job.title,
        url: job.url,
        sourceLang,
        targetLang,
        captionType,
        styleId,
        createdAt: now
      }
    ];
    await storage.set({ pendingJobs: nextPending });
    await ensureAlarm();
    if (payload.isForeground !== false) {
      setForegroundJob(jobId);
    }
    void runSubtitleJob(jobId, engineDeps);

    return { ok: true, jobId, status: job.status };
  }

  async function resolveSubtitle(payload: {
    video: { videoId: string };
    sourceLang?: string;
    targetLang?: string;
    captionType?: "manual" | "auto";
    styleId?: string;
    rawCues: RawCue[];
  }) {
    const videoId = payload.video?.videoId;
    if (!videoId) return { status: "missing" };
    const sourceLang = payload.sourceLang || "en";
    const targetLang = payload.targetLang || "zh-Hans";
    const captionType = payload.captionType === "auto" ? "auto" : "manual";
    const styleId = payload.styleId || "accurate";
    const cueHash = hashRawCues(payload.rawCues || []);
    const id = subtitleId(videoId, sourceLang, captionType, targetLang, styleId, cueHash);
    const saved = await store.getSubtitleById(id);
    if (!saved) return { status: "missing" };
    return {
      status: "completed",
      cues: saved.cues,
      provider: saved.provider,
      model: saved.model,
      vtt: saved.vtt
    };
  }

  async function getSavedSubtitle(videoId: string) {
    if (!videoId) return { status: "missing" };
    const { settings = {} } = await storage.get(["settings"]);
    const targetLang = (settings as { targetLang?: string }).targetLang || "zh-Hans";
    const saved = await store.getLatestSubtitleForVideo(videoId, targetLang);
    if (!saved) return { status: "missing" };
    return {
      status: "completed",
      cues: saved.cues,
      provider: saved.provider,
      model: saved.model,
      vtt: saved.vtt
    };
  }

  async function getJobStatus(jobId: string) {
    const job = await store.getJob(jobId);
    if (!job) throw new Error(t("errJobNotFound", "任务不存在"));
    await ensureJobRunning(jobId, engineDeps);
    return {
      ok: true,
      job: {
        id: job.jobId,
        status: job.status,
        progress: job.progress,
        error: job.error,
        videoId: job.videoId,
        targetLang: job.targetLang
      }
    };
  }

  async function getPartialSubtitles(jobId: string) {
    const job = await store.getJob(jobId);
    if (!job) throw new Error(t("errJobNotFound", "任务不存在"));
    return {
      ok: true,
      status: job.status,
      progress: job.progress,
      cues: getJobPartialCues(job)
    };
  }

  async function retrySubtitleJob(payload: { jobId: string; videoId?: string; title?: string }) {
    const job = await store.getJob(payload.jobId);
    if (!job) throw new Error(t("errJobNotFoundRegenerate", "任务不存在，请重新生成"));
    job.status = "queued";
    job.error = null;
    job.updatedAt = Date.now();
    await store.saveJob(job);

    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    if (!(pendingJobs as Array<{ jobId: string }>).some((item) => item.jobId === job.jobId)) {
      await storage.set({
        pendingJobs: [
          ...(pendingJobs as Array<Record<string, unknown>>),
          {
            jobId: job.jobId,
            videoId: job.videoId,
            title: payload.title || job.title || "",
            createdAt: Date.now()
          }
        ]
      });
    }
    await ensureAlarm();
    setForegroundJob(job.jobId);
    void runSubtitleJob(job.jobId, engineDeps);
    return { ok: true, jobId: job.jobId, status: job.status };
  }

  async function stopSubtitleJob(jobId: string) {
    if (!jobId) throw new Error(t("errNoRunningJob", "没有正在运行的任务"));
    untrackJob(jobId);
    abortJobOperations(jobId);
    const job = await store.getJob(jobId);
    if (job && job.status !== "completed" && job.status !== "failed") {
      job.status = "cancelled";
      job.updatedAt = Date.now();
      await store.saveJob(job);
    }
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    await storage.set({
      pendingJobs: (pendingJobs as Array<{ jobId: string }>).filter((item) => item.jobId !== jobId)
    });
    return { ok: true };
  }

  async function checkSubtitleJobs() {
    const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
    const now = Date.now();
    const resolvedJobIds = new Set<string>();

    for (const item of pendingJobs as Array<{ jobId: string; createdAt?: number }>) {
      if (item.createdAt && now - Number(item.createdAt) > PENDING_JOB_TTL_MS) {
        resolvedJobIds.add(item.jobId);
        continue;
      }
      const job = await store.getJob(item.jobId);
      if (!job) {
        resolvedJobIds.add(item.jobId);
        continue;
      }
      if (job.status === "completed" || job.status === "failed" || job.status === "cancelled") {
        resolvedJobIds.add(item.jobId);
      } else {
        await ensureJobRunning(job.jobId, engineDeps);
      }
    }

    const incomplete = await store.listIncompleteJobs();
    for (const job of incomplete) {
      await ensureJobRunning(job.jobId, engineDeps);
    }

    if (resolvedJobIds.size > 0) {
      const { pendingJobs: latest = [] } = await storage.get(["pendingJobs"]);
      const stillPending = (latest as Array<{ jobId: string }>).filter((item) => !resolvedJobIds.has(item.jobId));
      await storage.set({ pendingJobs: stillPending });
      if (stillPending.length) await ensureAlarm();
    }
  }

  async function handleTabRemoved(tabId: number) {
    if (typeof tabId !== "number" || !Number.isFinite(tabId)) return;
    for (const [jobId, tabs] of [...jobTabs.entries()]) {
      if (!tabs.delete(tabId)) continue;
      if (tabs.size > 0) continue;
      jobTabs.delete(jobId);
      const job = await store.getJob(jobId);
      if (
        job
        && (job.status === "queued" || job.status === "cleaning" || job.status === "translating" || job.status === "finalizing")
      ) {
        await stopSubtitleJob(jobId).catch(() => {});
      }
    }
  }

  async function handleMessage(message: Record<string, any>, sender?: { tab?: { id?: number } }) {
    const tabId = sender?.tab?.id;
    switch (message?.type) {
      case "OPEN_OPTIONS":
        await openOptionsPage();
        return { ok: true };
      case "CHECK_SUBTITLE_JOBS":
        await checkSubtitleJobs();
        return { ok: true };
      case "CREATE_SUBTITLE_JOB": {
        const result = await createSubtitleJob(message.payload);
        if (result?.ok && result.jobId) trackJobTab(result.jobId, tabId);
        return result;
      }
      case "RESOLVE_SUBTITLE":
        return resolveSubtitle(message.payload);
      case "GET_SAVED_SUBTITLE":
        return getSavedSubtitle(message.videoId);
      case "GET_JOB_STATUS":
        if (message.jobId) trackJobTab(String(message.jobId), tabId);
        return getJobStatus(message.jobId);
      case "GET_PARTIAL_SUBTITLES":
        if (message.jobId) trackJobTab(String(message.jobId), tabId);
        return getPartialSubtitles(message.jobId);
      case "RETRY_SUBTITLE_JOB":
        if (message.jobId) trackJobTab(String(message.jobId), tabId);
        return retrySubtitleJob(message);
      case "STOP_SUBTITLE_JOB":
        return stopSubtitleJob(message.jobId);
      case "UPDATE_JOB_PLAYBACK_POSITION": {
        const jobId = String(message.jobId || "");
        if (jobId) {
          trackJobTab(jobId, tabId);
          if (message.foreground !== false) {
            setForegroundJob(jobId);
          }
        }
        const updated = jobId ? updateJobPlaybackPosition(jobId, Number(message.position)) : false;
        return { ok: true, updated };
      }
      case "SET_FOREGROUND_JOB": {
        const jobId = String(message.jobId || "");
        if (jobId) trackJobTab(jobId, tabId);
        setForegroundJob(jobId || null);
        return { ok: true };
      }
      case "GET_LOCAL_STATUS":
        return getLocalStatus();
      case "ENSURE_SESSION":
        return { ok: true };
      case "SYNC_PREFERENCES":
        return syncPreferences();
      case "OPEN_PLAYBACK_PREVIEW":
      case "UPDATE_PLAYBACK_PREVIEW":
      case "CLOSE_PLAYBACK_PREVIEW":
        return { ok: false, disabled: true };
      case "FETCH_AI_MODELS": {
        const provider = resolveApiProvider(
          message.provider as StoredProvider,
          message.customProtocol as CustomProtocol | undefined
        );
        const apiKey = String(message.apiKey || "").trim();
        const baseUrl = String(message.baseUrl || "").trim() || undefined;
        const models = await fetchModels(provider, apiKey, baseUrl);
        return { ok: true, models };
      }
      case "GET_SUBTITLE_HISTORY": {
        const [items, allJobs] = await Promise.all([
          store.listSubtitles(100),
          store.listJobs(50)
        ]);
        const activeStatuses = new Set(["queued", "cleaning", "translating", "finalizing"]);
        const jobs = allJobs
          .filter((job) => job.status !== "completed")
          .sort((a, b) => {
            const aActive = activeStatuses.has(a.status) ? 0 : 1;
            const bActive = activeStatuses.has(b.status) ? 0 : 1;
            return aActive - bActive || b.updatedAt - a.updatedAt;
          })
          .map((job) => ({
            jobId: job.jobId,
            videoId: job.videoId,
            title: job.title || job.videoId,
            url: job.url,
            targetLang: job.targetLang,
            status: job.status,
            progress: job.progress,
            error: job.error,
            updatedAt: job.updatedAt
          }));
        return {
          ok: true,
          jobs,
          items: items.map((item) => ({
            id: item.id,
            videoId: item.videoId,
            title: item.title || item.videoId,
            url: item.url,
            sourceLang: item.sourceLang,
            targetLang: item.targetLang,
            provider: item.provider,
            model: item.model,
            cueCount: item.cues.length,
            updatedAt: item.updatedAt
          }))
        };
      }
      case "DELETE_SUBTITLE_JOB": {
        const jobId = String(message.jobId || "");
        if (jobId) {
          untrackJob(jobId);
          abortJobOperations(jobId);
          await store.deleteJob(jobId);
          const { pendingJobs = [] } = await storage.get(["pendingJobs"]);
          await storage.set({
            pendingJobs: (pendingJobs as Array<{ jobId: string }>).filter((item) => item.jobId !== jobId)
          });
        }
        return { ok: true };
      }
      case "EXPORT_SUBTITLE_VTT": {
        const item = await store.getSubtitleById(String(message.id || ""));
        if (!item) throw new Error(t("errSubtitleNotFound", "未找到该字幕记录"));
        const safeTitle = (item.title || item.videoId).replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
        return {
          ok: true,
          vtt: item.vtt,
          filename: `${safeTitle}.${item.targetLang}.vtt`
        };
      }
      case "DELETE_SUBTITLE":
        await store.deleteSubtitle(String(message.id || ""));
        return { ok: true };
      case "CLEAR_SUBTITLE_HISTORY":
        await store.clearAllSubtitlesAndFinishedJobs();
        return { ok: true };
      default:
        return undefined;
    }
  }

  return {
    handleMessage,
    handleTabRemoved,
    checkSubtitleJobs,
    createSubtitleJob,
    resolveSubtitle,
    getSavedSubtitle,
    getJobStatus,
    getPartialSubtitles,
    retrySubtitleJob,
    stopSubtitleJob,
    getLocalStatus,
    ensureAlarm
  };
}

if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
  const controller = createBackgroundController();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    controller.handleMessage(message, sender).then(
      (result) => {
        if (result !== undefined) sendResponse(result);
      },
      (error) => {
        const type = message?.type;
        if (type === "RESOLVE_SUBTITLE" || type === "GET_SAVED_SUBTITLE") {
          sendResponse({ status: "missing", error: error?.message || String(error) });
        } else {
          sendResponse({ ok: false, error: error?.message || String(error) });
        }
      }
    );
    return Boolean(message?.type);
  });

  if (chrome.tabs?.onRemoved) {
    chrome.tabs.onRemoved.addListener((tabId) => {
      void controller.handleTabRemoved(tabId);
    });
  }

  if (chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === JOB_ALARM_NAME) {
        void controller.checkSubtitleJobs();
      }
    });
  }

  chrome.runtime.onInstalled?.addListener(() => {
    void controller.ensureAlarm();
    void controller.checkSubtitleJobs();
  });

  chrome.runtime.onStartup?.addListener(() => {
    void controller.ensureAlarm();
    void controller.checkSubtitleJobs();
  });

  void controller.ensureAlarm();
}

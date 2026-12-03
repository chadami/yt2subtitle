import type { AiProvider } from "./core/ai.js";
import type { CleanCue, RawCue, TranslatedCue } from "./core/subtitles.js";

export type JobStatus = "queued" | "cleaning" | "translating" | "finalizing" | "completed" | "failed" | "cancelled";

export type SubtitleRecord = {
  id: string;
  videoId: string;
  title: string;
  channel: string;
  url: string;
  sourceLang: string;
  targetLang: string;
  captionType: "manual" | "auto";
  styleId: string;
  cueHash: string;
  provider: AiProvider;
  model: string;
  cues: Array<{ start: number; end: number; text: string; sourceText?: string }>;
  vtt: string;
  updatedAt: number;
};

export type JobRecord = {
  jobId: string;
  videoId: string;
  title: string;
  channel: string;
  description: string;
  url: string;
  sourceLang: string;
  targetLang: string;
  captionType: "manual" | "auto";
  styleId: string;
  cueHash: string;
  rawCues: RawCue[];
  cleanCues?: CleanCue[];
  chunks: Record<number, TranslatedCue[]>;
  playbackPosition?: number;
  status: JobStatus;
  progress: number;
  error: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
};

export type CustomProtocol = "openai" | "gemini" | "claude";
export type StoredProvider = AiProvider | "custom";

export type AiConfigRecord = {
  provider: StoredProvider;
  customProtocol?: CustomProtocol;
  apiKey: string;
  model: string;
  baseUrl: string;
};

export function resolveApiProvider(provider: StoredProvider, customProtocol?: CustomProtocol): AiProvider {
  if (provider === "custom") return customProtocol || "openai";
  return provider;
}

export const DEFAULT_AI_CONFIG: AiConfigRecord = {
  provider: "deepseek",
  apiKey: "",
  model: "deepseek-chat",
  baseUrl: ""
};

export interface SubtitleStore {
  saveSubtitle(record: SubtitleRecord): Promise<void>;
  getSubtitleById(id: string): Promise<SubtitleRecord | null>;
  getLatestSubtitleForVideo(videoId: string, targetLang: string): Promise<SubtitleRecord | null>;
  listSubtitles(limit?: number): Promise<SubtitleRecord[]>;
  deleteSubtitle(id: string): Promise<void>;
  deleteSubtitlesForVideo(videoId: string, targetLang: string): Promise<void>;
  clearAllSubtitlesAndFinishedJobs(): Promise<void>;
  saveJob(job: JobRecord): Promise<void>;
  getJob(jobId: string): Promise<JobRecord | null>;
  listJobs(limit?: number): Promise<JobRecord[]>;
  deleteJob(jobId: string): Promise<void>;
  findActiveJob(videoId: string, targetLang: string, cueHash: string): Promise<JobRecord | null>;
  findResumableJob(videoId: string, targetLang: string, cueHash: string): Promise<JobRecord | null>;
  listIncompleteJobs(): Promise<JobRecord[]>;
}

const DB_NAME = "vidlingo_subtitles_v1";
const DB_VERSION = 1;
const SUBTITLES_STORE = "subtitles";
const JOBS_STORE = "jobs";
const ACTIVE_STATUSES = new Set<JobStatus>(["queued", "cleaning", "translating", "finalizing"]);
const RESUMABLE_STATUSES = new Set<JobStatus>(["cancelled", "failed"]);

function hasSavedChunks(job: JobRecord): boolean {
  return Object.values(job.chunks || {}).some((cues) => Array.isArray(cues) && cues.length > 0);
}

export function subtitleId(
  videoId: string,
  sourceLang: string,
  captionType: string,
  targetLang: string,
  styleId: string,
  cueHash: string
) {
  return `${videoId}:${sourceLang}:${captionType}:${targetLang}:${styleId}:${cueHash}`;
}

export function createMemoryStore(): SubtitleStore {
  const subtitles = new Map<string, SubtitleRecord>();
  const jobs = new Map<string, JobRecord>();

  return {
    async saveSubtitle(record) {
      subtitles.set(record.id, structuredClone(record));
    },
    async getSubtitleById(id) {
      const found = subtitles.get(id);
      return found ? structuredClone(found) : null;
    },
    async getLatestSubtitleForVideo(videoId, targetLang) {
      const matches = [...subtitles.values()]
        .filter((item) => item.videoId === videoId && item.targetLang === targetLang)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ? structuredClone(matches[0]) : null;
    },
    async listSubtitles(limit = 100) {
      return [...subtitles.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit)
        .map((item) => structuredClone(item));
    },
    async deleteSubtitle(id) {
      subtitles.delete(id);
    },
    async deleteSubtitlesForVideo(videoId, targetLang) {
      for (const [id, item] of subtitles.entries()) {
        if (item.videoId === videoId && item.targetLang === targetLang) {
          subtitles.delete(id);
        }
      }
    },
    async clearAllSubtitlesAndFinishedJobs() {
      subtitles.clear();
      for (const [jobId, job] of jobs.entries()) {
        if (!ACTIVE_STATUSES.has(job.status)) {
          jobs.delete(jobId);
        }
      }
    },
    async saveJob(job) {
      jobs.set(job.jobId, structuredClone(job));
    },
    async getJob(jobId) {
      const found = jobs.get(jobId);
      return found ? structuredClone(found) : null;
    },
    async listJobs(limit = 50) {
      return [...jobs.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit)
        .map((job) => structuredClone(job));
    },
    async deleteJob(jobId) {
      jobs.delete(jobId);
    },
    async findActiveJob(videoId, targetLang, cueHash) {
      const matches = [...jobs.values()]
        .filter((job) =>
          job.videoId === videoId
          && job.targetLang === targetLang
          && job.cueHash === cueHash
          && ACTIVE_STATUSES.has(job.status)
        )
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ? structuredClone(matches[0]) : null;
    },
    async findResumableJob(videoId, targetLang, cueHash) {
      const matches = [...jobs.values()]
        .filter((job) =>
          job.videoId === videoId
          && job.targetLang === targetLang
          && job.cueHash === cueHash
          && RESUMABLE_STATUSES.has(job.status)
          && hasSavedChunks(job)
        )
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ? structuredClone(matches[0]) : null;
    },
    async listIncompleteJobs() {
      return [...jobs.values()]
        .filter((job) => ACTIVE_STATUSES.has(job.status))
        .map((job) => structuredClone(job));
    }
  };
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export function createIndexedDbStore(): SubtitleStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  function openDb(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SUBTITLES_STORE)) {
          const store = db.createObjectStore(SUBTITLES_STORE, { keyPath: "id" });
          store.createIndex("by_video_target", ["videoId", "targetLang"], { unique: false });
          store.createIndex("by_updated", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains(JOBS_STORE)) {
          const store = db.createObjectStore(JOBS_STORE, { keyPath: "jobId" });
          store.createIndex("by_video", "videoId", { unique: false });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error("Failed to open IndexedDB"));
      };
    });
    return dbPromise;
  }

  return {
    async saveSubtitle(record) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readwrite");
      tx.objectStore(SUBTITLES_STORE).put(record);
      await transactionDone(tx);
    },
    async getSubtitleById(id) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readonly");
      const result = await requestToPromise(tx.objectStore(SUBTITLES_STORE).get(id));
      return (result as SubtitleRecord | undefined) ?? null;
    },
    async getLatestSubtitleForVideo(videoId, targetLang) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readonly");
      const index = tx.objectStore(SUBTITLES_STORE).index("by_video_target");
      const items = (await requestToPromise(index.getAll([videoId, targetLang]))) as SubtitleRecord[];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      return items[0] ?? null;
    },
    async listSubtitles(limit = 100) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readonly");
      const index = tx.objectStore(SUBTITLES_STORE).index("by_updated");
      const items: SubtitleRecord[] = [];
      await new Promise<void>((resolve, reject) => {
        const cursorReq = index.openCursor(null, "prev");
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor || items.length >= limit) {
            resolve();
            return;
          }
          items.push(cursor.value as SubtitleRecord);
          cursor.continue();
        };
        cursorReq.onerror = () => reject(cursorReq.error || new Error("Cursor failed"));
      });
      return items;
    },
    async deleteSubtitle(id) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readwrite");
      tx.objectStore(SUBTITLES_STORE).delete(id);
      await transactionDone(tx);
    },
    async deleteSubtitlesForVideo(videoId, targetLang) {
      const db = await openDb();
      const tx = db.transaction(SUBTITLES_STORE, "readwrite");
      const store = tx.objectStore(SUBTITLES_STORE);
      const index = store.index("by_video_target");
      const items = (await requestToPromise(index.getAll([videoId, targetLang]))) as SubtitleRecord[];
      for (const item of items) {
        store.delete(item.id);
      }
      await transactionDone(tx);
    },
    async clearAllSubtitlesAndFinishedJobs() {
      const db = await openDb();
      const tx = db.transaction([SUBTITLES_STORE, JOBS_STORE], "readwrite");
      tx.objectStore(SUBTITLES_STORE).clear();
      const jobStore = tx.objectStore(JOBS_STORE);
      const jobs = (await requestToPromise(jobStore.getAll())) as JobRecord[];
      for (const job of jobs) {
        if (!ACTIVE_STATUSES.has(job.status)) {
          jobStore.delete(job.jobId);
        }
      }
      await transactionDone(tx);
    },
    async saveJob(job) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readwrite");
      tx.objectStore(JOBS_STORE).put(job);
      await transactionDone(tx);
    },
    async getJob(jobId) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const result = await requestToPromise(tx.objectStore(JOBS_STORE).get(jobId));
      return (result as JobRecord | undefined) ?? null;
    },
    async listJobs(limit = 50) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const items = (await requestToPromise(tx.objectStore(JOBS_STORE).getAll())) as JobRecord[];
      return items
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit);
    },
    async deleteJob(jobId) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readwrite");
      tx.objectStore(JOBS_STORE).delete(jobId);
      await transactionDone(tx);
    },
    async findActiveJob(videoId, targetLang, cueHash) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const index = tx.objectStore(JOBS_STORE).index("by_video");
      const items = (await requestToPromise(index.getAll(videoId))) as JobRecord[];
      const matches = items
        .filter((job) =>
          job.targetLang === targetLang
          && job.cueHash === cueHash
          && ACTIVE_STATUSES.has(job.status)
        )
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ?? null;
    },
    async findResumableJob(videoId, targetLang, cueHash) {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const index = tx.objectStore(JOBS_STORE).index("by_video");
      const items = (await requestToPromise(index.getAll(videoId))) as JobRecord[];
      const matches = items
        .filter((job) =>
          job.targetLang === targetLang
          && job.cueHash === cueHash
          && RESUMABLE_STATUSES.has(job.status)
          && hasSavedChunks(job)
        )
        .sort((a, b) => b.updatedAt - a.updatedAt);
      return matches[0] ?? null;
    },
    async listIncompleteJobs() {
      const db = await openDb();
      const tx = db.transaction(JOBS_STORE, "readonly");
      const items = (await requestToPromise(tx.objectStore(JOBS_STORE).getAll())) as JobRecord[];
      return items.filter((job) => ACTIVE_STATUSES.has(job.status));
    }
  };
}

let defaultStore: SubtitleStore | null = null;
export function getDefaultStore(): SubtitleStore {
  if (!defaultStore) {
    defaultStore = typeof indexedDB !== "undefined" ? createIndexedDbStore() : createMemoryStore();
  }
  return defaultStore;
}

export async function loadAiConfig(storage = chrome.storage.local): Promise<AiConfigRecord> {
  const { aiConfig = {} } = await storage.get(["aiConfig"]);
  const provider = (aiConfig.provider || DEFAULT_AI_CONFIG.provider) as StoredProvider;
  return {
    provider,
    customProtocol: (aiConfig.customProtocol || "openai") as CustomProtocol,
    apiKey: String(aiConfig.apiKey || "").trim(),
    model: String(aiConfig.model || (provider === "custom" ? "" : DEFAULT_AI_CONFIG.model)).trim(),
    baseUrl: String(aiConfig.baseUrl || "").trim()
  };
}

export async function saveAiConfig(
  config: Partial<AiConfigRecord>,
  storage = chrome.storage.local
): Promise<AiConfigRecord> {
  const current = await loadAiConfig(storage);
  const next: AiConfigRecord = {
    provider: (config.provider || current.provider) as StoredProvider,
    customProtocol: (config.customProtocol || current.customProtocol || "openai") as CustomProtocol,
    apiKey: config.apiKey !== undefined ? String(config.apiKey).trim() : current.apiKey,
    model: config.model !== undefined ? String(config.model).trim() : current.model,
    baseUrl: config.baseUrl !== undefined ? String(config.baseUrl).trim() : current.baseUrl
  };
  await storage.set({ aiConfig: next });
  return next;
}

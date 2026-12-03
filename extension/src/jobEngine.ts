import {
  translateChunk,
  type AiConfig
} from "./core/ai.js";
import { AiDeadlineExceeded, withAiDeadline } from "./core/aiDeadline.js";
import {
  chunkCues,
  coveredSourceIndexes,
  finalizeTranslatedCues,
  prepareSourceCues,
  toVtt,
  type CleanCue,
  type RawCue,
  type TranslatedCue
} from "./core/subtitles.js";
import { createHash } from "./cryptoShim.js";
import {
  getDefaultStore,
  resolveApiProvider,
  subtitleId,
  type AiConfigRecord,
  type JobRecord,
  type SubtitleStore
} from "./store.js";
import { t } from "./i18n.js";

const FIRST_REQUEST_CUES = 3;
const REQUEST_CUES = 12;
const MIN_SPLIT_CUES = 6;
const REQUEST_CHARACTERS = 1400;
const CONTEXT_CUES = 8;
const AI_REQUEST_CONCURRENCY = 3;
const AI_BUDGET_MS = 120_000;

export class JobCancelled extends Error {
  constructor() {
    super(t("errJobCancelled", "任务已停止"));
    this.name = "JobCancelled";
  }
}

export type JobEngineDeps = {
  store?: SubtitleStore;
  getAiConfig: () => Promise<AiConfigRecord>;
  translateChunkFn?: typeof translateChunk;
  onJobResolved?: (job: JobRecord) => Promise<void> | void;
};

type RequestUnit = { chunkIndex: number; cues: CleanCue[] };

const operations = new Map<string, Set<AbortController>>();
const runningJobs = new Set<string>();
const playbackPositions = new Map<string, number>();
let foregroundJobId: string | null = null;

export function setForegroundJob(jobId: string | null) {
  foregroundJobId = jobId ? String(jobId) : null;
}

export function getForegroundJobId(): string | null {
  return foregroundJobId;
}

type PoolWaiter = {
  jobId: string;
  firstUnit: boolean;
  seq: number;
  signal: AbortSignal;
  resolve: (release: () => void) => void;
  reject: (reason?: unknown) => void;
  onAbort: () => void;
};

class GlobalAiPool {
  private inFlight = 0;
  private seqCounter = 0;
  private waiters: PoolWaiter[] = [];

  constructor(private readonly maxConcurrency: number) {}

  acquire(jobId: string, firstUnit: boolean, signal: AbortSignal): Promise<() => void> {
    if (signal.aborted) {
      return Promise.reject(signal.reason);
    }
    if (this.inFlight < this.maxConcurrency) {
      this.inFlight++;
      return Promise.resolve(this.makeRelease());
    }
    return new Promise<() => void>((resolve, reject) => {
      const waiter: PoolWaiter = {
        jobId,
        firstUnit,
        seq: ++this.seqCounter,
        signal,
        resolve,
        reject,
        onAbort: () => {
          const idx = this.waiters.indexOf(waiter);
          if (idx !== -1) this.waiters.splice(idx, 1);
          reject(signal.reason);
        }
      };
      this.waiters.push(waiter);
      signal.addEventListener("abort", waiter.onAbort, { once: true });
    });
  }

  private makeRelease(): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.inFlight = Math.max(0, this.inFlight - 1);
      this.drain();
    };
  }

  private compareWaiters(a: PoolWaiter, b: PoolWaiter): number {
    const aFg = a.jobId === foregroundJobId ? 0 : 1;
    const bFg = b.jobId === foregroundJobId ? 0 : 1;
    if (aFg !== bFg) return aFg - bFg;
    const aFirst = a.firstUnit ? 0 : 1;
    const bFirst = b.firstUnit ? 0 : 1;
    if (aFirst !== bFirst) return aFirst - bFirst;
    return a.seq - b.seq;
  }

  private drain() {
    while (this.inFlight < this.maxConcurrency && this.waiters.length > 0) {
      let bestIndex = 0;
      for (let i = 1; i < this.waiters.length; i++) {
        if (this.compareWaiters(this.waiters[i], this.waiters[bestIndex]) < 0) {
          bestIndex = i;
        }
      }
      const [waiter] = this.waiters.splice(bestIndex, 1);
      waiter.signal.removeEventListener("abort", waiter.onAbort);
      if (waiter.signal.aborted) {
        waiter.reject(waiter.signal.reason);
        continue;
      }
      this.inFlight++;
      waiter.resolve(this.makeRelease());
    }
  }
}

const globalAiPool = new GlobalAiPool(AI_REQUEST_CONCURRENCY);

export function normalizePlaybackPosition(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function updateJobPlaybackPosition(jobId: string, position: number): boolean {
  if (!runningJobs.has(jobId)) return false;
  playbackPositions.set(jobId, normalizePlaybackPosition(position));
  return true;
}

function compareUnitsByStart(a: RequestUnit, b: RequestUnit): number {
  const aStart = a.cues[0]?.start ?? 0;
  const bStart = b.cues[0]?.start ?? 0;
  if (aStart !== bStart) return aStart - bStart;
  return (a.cues[0]?.index ?? 0) - (b.cues[0]?.index ?? 0);
}

export function pickNextUnitIndex(units: RequestUnit[], position: number): number {
  if (!units.length) return -1;
  let bestForwardIndex = -1;
  let bestFallbackIndex = 0;

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    if (compareUnitsByStart(unit, units[bestFallbackIndex]) < 0) {
      bestFallbackIndex = i;
    }
    const unitEnd = unit.cues[unit.cues.length - 1]?.end ?? 0;
    if (unitEnd >= position) {
      if (bestForwardIndex === -1 || compareUnitsByStart(unit, units[bestForwardIndex]) < 0) {
        bestForwardIndex = i;
      }
    }
  }

  return bestForwardIndex !== -1 ? bestForwardIndex : bestFallbackIndex;
}

export function abortJobOperations(jobId: string) {
  for (const controller of operations.get(jobId) || []) {
    controller.abort(new JobCancelled());
  }
}

export function isJobRunning(jobId: string) {
  return runningJobs.has(jobId);
}

export function hashRawCues(rawCues: RawCue[]): string {
  const stableCues = rawCues.map((cue) => ({
    start: Number(Number(cue.start).toFixed(3)),
    end: Number(Number(cue.end).toFixed(3)),
    text: String(cue.text || "").trim()
  }));
  return createHash("sha256").update(JSON.stringify(stableCues)).digest("hex");
}

function requestUnits(chunkIndex: number, cues: CleanCue[]) {
  const units: RequestUnit[] = [];
  let current: CleanCue[] = [];
  let characters = 0;
  for (const cue of cues) {
    if (current.length >= REQUEST_CUES || (current.length && characters + cue.text.length > REQUEST_CHARACTERS)) {
      units.push({ chunkIndex, cues: current });
      current = [];
      characters = 0;
    }
    current.push(cue);
    characters += cue.text.length;
  }
  if (current.length) units.push({ chunkIndex, cues: current });
  return units;
}

function sourceTextForCue(cue: TranslatedCue, cleanCueByIndex: Map<number, CleanCue>) {
  const parts: string[] = [];
  for (const index of cue.sourceIndexes || []) {
    const sourceCue = cleanCueByIndex.get(index);
    if (sourceCue) parts.push(sourceCue.text);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function attachSourceText(cues: TranslatedCue[], cleanCueByIndex: Map<number, CleanCue>) {
  return cues.map((cue) => ({
    ...cue,
    sourceText: cue.sourceText || sourceTextForCue(cue, cleanCueByIndex)
  }));
}

async function withJobOperation<T>(
  jobId: string,
  store: SubtitleStore,
  operation: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  const group = operations.get(jobId) || new Set<AbortController>();
  group.add(controller);
  operations.set(jobId, group);
  try {
    const job = await store.getJob(jobId);
    if (job?.status === "cancelled") throw new JobCancelled();
    controller.signal.throwIfAborted();
    return await operation(controller.signal);
  } finally {
    group.delete(controller);
    if (!group.size) operations.delete(jobId);
  }
}

export function getJobPartialCues(job: JobRecord) {
  const cues: TranslatedCue[] = [];
  const indexes = Object.keys(job.chunks || {})
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  for (const index of indexes) {
    cues.push(...(job.chunks[index] || []));
  }
  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return finalizeTranslatedCues(cues, job.targetLang).map(({ start, end, text, sourceText }) => ({
    start,
    end,
    text,
    sourceText
  }));
}

export async function runSubtitleJob(jobId: string, deps: JobEngineDeps): Promise<JobRecord | null> {
  if (runningJobs.has(jobId)) return null;
  runningJobs.add(jobId);
  const store = deps.store || getDefaultStore();
  const translate = deps.translateChunkFn || translateChunk;

  try {
    return await withJobOperation(jobId, store, async (jobSignal) => {
      const job = await store.getJob(jobId);
      if (!job) throw new Error("Job not found");
      if (job.status === "cancelled") throw new JobCancelled();
      if (!playbackPositions.has(jobId)) {
        playbackPositions.set(jobId, normalizePlaybackPosition(job.playbackPosition));
      }

      const aiConfigRecord = await deps.getAiConfig();
      if (!aiConfigRecord.apiKey || !aiConfigRecord.model) {
        throw new Error(t("errConfigureApiKeyAndModel", "请先在插件设置中配置 AI API Key 和模型。"));
      }

      const aiConfig: AiConfig = {
        provider: resolveApiProvider(aiConfigRecord.provider, aiConfigRecord.customProtocol),
        apiKey: aiConfigRecord.apiKey,
        model: aiConfigRecord.model,
        baseUrl: aiConfigRecord.baseUrl || undefined
      };

      job.status = "cleaning";
      job.progress = Math.max(job.progress, 10);
      job.error = null;
      job.updatedAt = Date.now();
      await store.saveJob(job);

      const cleanCues = job.cleanCues?.length
        ? job.cleanCues
        : prepareSourceCues(job.rawCues, job.captionType);
      job.cleanCues = cleanCues;
      job.status = "translating";
      job.progress = Math.max(job.progress, 25);
      job.updatedAt = Date.now();
      await store.saveJob(job);

      const chunks = chunkCues(cleanCues);
      const chunkResults: TranslatedCue[][] = chunks.map((_, index) => [...(job.chunks?.[index] || [])]);
      const completedSources = new Set<number>();
      const units: RequestUnit[] = [];
      let firstUnit: RequestUnit | undefined;
      const needsFirstResult = !chunkResults.some((cues) => cues.length > 0);

      const pendingByChunk = chunks.map((chunk, chunkIndex) => {
        const covered = coveredSourceIndexes(chunkResults[chunkIndex]);
        for (const sourceIndex of covered) completedSources.add(sourceIndex);
        return chunk.filter((cue) => !covered.has(cue.index));
      });

      if (needsFirstResult) {
        const anchorPosition = playbackPositions.get(jobId) ?? normalizePlaybackPosition(job.playbackPosition);
        let anchorChunkIndex = -1;
        let anchorCueOffset = 0;

        for (let chunkIndex = 0; chunkIndex < pendingByChunk.length; chunkIndex++) {
          const pending = pendingByChunk[chunkIndex];
          const offset = pending.findIndex((cue) => cue.end >= anchorPosition);
          if (offset !== -1) {
            anchorChunkIndex = chunkIndex;
            anchorCueOffset = offset;
            break;
          }
          if (anchorChunkIndex === -1 && pending.length > 0) {
            anchorChunkIndex = chunkIndex;
            anchorCueOffset = 0;
          }
        }

        pendingByChunk.forEach((pending, chunkIndex) => {
          if (chunkIndex === anchorChunkIndex && pending.length) {
            const before = pending.slice(0, anchorCueOffset);
            if (before.length) units.push(...requestUnits(chunkIndex, before));
            firstUnit = {
              chunkIndex,
              cues: pending.slice(anchorCueOffset, anchorCueOffset + FIRST_REQUEST_CUES)
            };
            const after = pending.slice(anchorCueOffset + FIRST_REQUEST_CUES);
            if (after.length) units.push(...requestUnits(chunkIndex, after));
          } else if (pending.length) {
            units.push(...requestUnits(chunkIndex, pending));
          }
        });
      } else {
        pendingByChunk.forEach((pending, chunkIndex) => {
          if (pending.length) units.push(...requestUnits(chunkIndex, pending));
        });
      }

      const positionByIndex = new Map(cleanCues.map((cue, position) => [cue.index, position]));
      const cleanCueByIndex = new Map(cleanCues.map((cue) => [cue.index, cue]));
      const pool = new AbortController();
      const poolSignal = AbortSignal.any([jobSignal, pool.signal]);

      async function runUnit(unit: RequestUnit, first: boolean) {
        poolSignal.throwIfAborted();
        const firstPosition = positionByIndex.get(unit.cues[0].index)!;
        const lastPosition = positionByIndex.get(unit.cues[unit.cues.length - 1].index)!;
        const previousContext = cleanCues.slice(Math.max(0, firstPosition - CONTEXT_CUES), firstPosition);
        const nextContext = cleanCues.slice(lastPosition + 1, lastPosition + 1 + CONTEXT_CUES);

        const result = attachSourceText(
          await withAiDeadline(first ? "首批 AI 字幕" : "AI 字幕批次", AI_BUDGET_MS, (signal) =>
            translate({
              aiConfig: { ...aiConfig, signal: AbortSignal.any([poolSignal, signal]) },
              videoContext: { title: job.title, channel: job.channel, description: job.description },
              previousContext,
              rawCues: unit.cues,
              nextContext,
              targetLanguage: job.targetLang
            })
          ),
          cleanCueByIndex
        );

        jobSignal.throwIfAborted();
        const chunkResult = chunkResults[unit.chunkIndex];
        chunkResult.push(...result);
        chunkResult.sort((a, b) => a.start - b.start || a.end - b.end);
        for (const sourceIndex of coveredSourceIndexes(result)) {
          completedSources.add(sourceIndex);
        }
        job.chunks[unit.chunkIndex] = [...chunkResult];
        job.progress = 25 + Math.round((completedSources.size / Math.max(1, cleanCues.length)) * 55);
        job.updatedAt = Date.now();
        await store.saveJob(job);
      }

      let firstRelease: (() => void) | null = null;
      if (firstUnit) {
        firstRelease = await globalAiPool.acquire(jobId, true, poolSignal);
        try {
          await runUnit(firstUnit, true);
        } catch (error) {
          firstRelease();
          firstRelease = null;
          throw error;
        }
        if (!units.length || poolSignal.aborted) {
          firstRelease();
          firstRelease = null;
        }
      }

      let failure: unknown;
      const workerCount = Math.min(AI_REQUEST_CONCURRENCY, units.length);
      const workerPromises = Array.from({ length: workerCount }, () => {
        let slotPromise: Promise<() => void> | null = globalAiPool.acquire(jobId, false, poolSignal);
        return (async () => {
          while (slotPromise && !poolSignal.aborted) {
            let release: () => void;
            try {
              release = await slotPromise;
            } catch {
              return;
            }
            slotPromise = null;

            if (poolSignal.aborted || !units.length) {
              release();
              return;
            }

            const position = playbackPositions.get(jobId) ?? normalizePlaybackPosition(job.playbackPosition);
            const nextIndex = pickNextUnitIndex(units, position);
            if (nextIndex < 0) {
              release();
              return;
            }
            const [unit] = units.splice(nextIndex, 1);
            let splitRetry = false;
            try {
              await runUnit(unit, false);
            } catch (error) {
              if (
                error instanceof AiDeadlineExceeded
                && !jobSignal.aborted
                && !pool.signal.aborted
                && unit.cues.length >= MIN_SPLIT_CUES
              ) {
                const midpoint = Math.ceil(unit.cues.length / 2);
                units.unshift(
                  { chunkIndex: unit.chunkIndex, cues: unit.cues.slice(0, midpoint) },
                  { chunkIndex: unit.chunkIndex, cues: unit.cues.slice(midpoint) }
                );
                splitRetry = true;
              } else {
                if (failure === undefined) {
                  failure = error;
                  pool.abort(error);
                }
                release();
                return;
              }
            }

            if ((units.length > 0 || splitRetry) && !poolSignal.aborted) {
              slotPromise = globalAiPool.acquire(jobId, false, poolSignal);
            }
            release();
          }
        })();
      });

      if (firstRelease) {
        firstRelease();
        firstRelease = null;
      }

      await Promise.all(workerPromises);

      if (failure !== undefined) throw failure;
      jobSignal.throwIfAborted();

      job.status = "finalizing";
      job.progress = 95;
      job.updatedAt = Date.now();
      await store.saveJob(job);

      const translated = chunkResults.flat();
      const finalized = finalizeTranslatedCues(translated, job.targetLang);
      jobSignal.throwIfAborted();

      const finalCues = finalized.map(({ start, end, text, sourceText }) => ({
        start,
        end,
        text,
        sourceText
      }));
      const vtt = toVtt(finalCues);

      const latest = await store.getJob(jobId);
      if (jobSignal.aborted || latest?.status === "cancelled") {
        throw new JobCancelled();
      }

      await store.deleteSubtitlesForVideo(job.videoId, job.targetLang);
      await store.saveSubtitle({
        id: subtitleId(job.videoId, job.sourceLang, job.captionType, job.targetLang, job.styleId, job.cueHash),
        videoId: job.videoId,
        title: job.title,
        channel: job.channel,
        url: job.url,
        sourceLang: job.sourceLang,
        targetLang: job.targetLang,
        captionType: job.captionType,
        styleId: job.styleId,
        cueHash: job.cueHash,
        provider: aiConfig.provider,
        model: aiConfig.model,
        cues: finalCues,
        vtt,
        updatedAt: Date.now()
      });

      job.status = "completed";
      job.progress = 100;
      job.error = null;
      job.completedAt = Date.now();
      job.updatedAt = Date.now();
      await store.saveJob(job);
      await deps.onJobResolved?.(job);
      return job;
    });
  } catch (error) {
    const existing = await store.getJob(jobId).catch(() => null);
    if (existing) {
      if (error instanceof JobCancelled || existing.status === "cancelled") {
        existing.status = "cancelled";
        existing.updatedAt = Date.now();
        await store.saveJob(existing).catch(() => {});
      } else {
        existing.status = "failed";
        existing.error = error instanceof Error ? error.message : String(error);
        existing.updatedAt = Date.now();
        await store.saveJob(existing).catch(() => {});
        await deps.onJobResolved?.(existing);
      }
    }
    return existing;
  } finally {
    runningJobs.delete(jobId);
    playbackPositions.delete(jobId);
    if (foregroundJobId === jobId) foregroundJobId = null;
  }
}

export async function ensureJobRunning(jobId: string, deps: JobEngineDeps): Promise<void> {
  if (runningJobs.has(jobId)) return;
  const store = deps.store || getDefaultStore();
  const job = await store.getJob(jobId);
  if (!job) return;
  if (job.status === "queued" || job.status === "cleaning" || job.status === "translating" || job.status === "finalizing") {
    void runSubtitleJob(jobId, deps);
  }
}

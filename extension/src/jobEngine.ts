import {
  translateChunk,
  type AiConfig
} from "../../backend/src/ai.js";
import { AiDeadlineExceeded, withAiDeadline } from "../../backend/src/aiDeadline.js";
import {
  chunkCues,
  coveredSourceIndexes,
  finalizeTranslatedCues,
  prepareSourceCues,
  toVtt,
  type CleanCue,
  type RawCue,
  type TranslatedCue
} from "../../backend/src/subtitles.js";
import { createHash } from "./cryptoShim.js";
import {
  getDefaultStore,
  resolveApiProvider,
  subtitleId,
  type AiConfigRecord,
  type JobRecord,
  type SubtitleStore
} from "./store.js";

const FIRST_REQUEST_CUES = 3;
const REQUEST_CUES = 12;
const MIN_SPLIT_CUES = 6;
const REQUEST_CHARACTERS = 1400;
const CONTEXT_CUES = 8;
const AI_REQUEST_CONCURRENCY = 3;
const AI_BUDGET_MS = 120_000;

export class JobCancelled extends Error {
  constructor() {
    super("任务已停止");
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

      const aiConfigRecord = await deps.getAiConfig();
      if (!aiConfigRecord.apiKey || !aiConfigRecord.model) {
        throw new Error("请先在插件设置中配置 AI API Key 和模型。");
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

      chunks.forEach((chunk, chunkIndex) => {
        const covered = coveredSourceIndexes(chunkResults[chunkIndex]);
        for (const sourceIndex of covered) completedSources.add(sourceIndex);
        let pending = chunk.filter((cue) => !covered.has(cue.index));
        if (needsFirstResult && !firstUnit && pending.length) {
          firstUnit = { chunkIndex, cues: pending.slice(0, FIRST_REQUEST_CUES) };
          pending = pending.slice(FIRST_REQUEST_CUES);
        }
        units.push(...requestUnits(chunkIndex, pending));
      });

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

      if (firstUnit) await runUnit(firstUnit, true);

      let failure: unknown;
      await Promise.all(
        Array.from({ length: Math.min(AI_REQUEST_CONCURRENCY, units.length) }, async () => {
          while (units.length && !poolSignal.aborted) {
            const unit = units.shift()!;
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
                continue;
              }
              if (failure === undefined) {
                failure = error;
                pool.abort(error);
              }
              return;
            }
          }
        })
      );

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

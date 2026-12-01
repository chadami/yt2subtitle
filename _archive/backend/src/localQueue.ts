import { env } from "./env.js";

type JobHandler = (jobId: string, attempts: number) => Promise<void>;

let handler: JobHandler | null = null;
const pending: Array<{ jobId: string; attempts: number }> = [];
const inFlight = new Set<string>();
let running = 0;

export function setLocalJobHandler(next: JobHandler) {
  handler = next;
  pump();
}

export async function enqueueLocalJob(jobId: string, options?: { attempts?: number }) {
  const attempts = options?.attempts ?? 1;
  if (inFlight.has(jobId)) return { id: jobId };
  const existing = pending.find((task) => task.jobId === jobId);
  if (existing) {
    existing.attempts = Math.max(existing.attempts, attempts);
    pump();
    return { id: jobId };
  }
  pending.push({ jobId, attempts });
  pump();
  return { id: jobId };
}

export function localQueueSnapshot() {
  return { running, pending: pending.length };
}

function pump() {
  if (!handler) return;
  while (running < env.WORKER_CONCURRENCY && pending.length > 0) {
    const task = pending.shift()!;
    if (inFlight.has(task.jobId)) continue;
    inFlight.add(task.jobId);
    running += 1;
    Promise.resolve()
      .then(() => handler!(task.jobId, task.attempts))
      .catch((error) => console.error("Local job runner error", error))
      .finally(() => {
        inFlight.delete(task.jobId);
        running -= 1;
        pump();
      });
  }
}

export function removePendingJob(jobId: string) {
  for (let index = pending.length - 1; index >= 0; index--) {
    if (pending[index].jobId === jobId) pending.splice(index, 1);
  }
}

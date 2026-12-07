import type { CacheClaimTrace } from "./cacheClaimTrace.js";

export type WriterOperation = "claim" | "publish" | "trim" | "discard" | "invalidate" |
  "renew" | "cleanup" | "registerLegacy" | "publishEdit" | "forgetEdit" | "statement" | "transaction";

export type WriterTiming = {
  ahead: number;
  waitMs: number;
  runMs: number;
  blockedByMs: Partial<Record<WriterOperation, number>>;
};

// One FIFO per writable connection. Cumulative occupancy lets a request measure
// only the portion of preceding work that overlaps its own wait.
export class CorpusWriterQueue {
  private tail: Promise<void> = Promise.resolve();
  private depth = 0;
  private occupied: Partial<Record<WriterOperation, number>> = {};
  private active?: { operation: WriterOperation; start: number };

  private occupancy(now: number) {
    const totals = { ...this.occupied };
    if (this.active) {
      const { operation, start } = this.active;
      totals[operation] = (totals[operation] ?? 0) + (now - start);
    }
    return totals;
  }

  enqueue<T>(operation: WriterOperation, work: () => Promise<T>, trace?: CacheClaimTrace) {
    const ahead = this.depth++;
    const queued = performance.now();
    const before = trace && ahead ? this.occupancy(queued) : {};
    let start: number | undefined;
    let finish: number | undefined;
    let atStart: typeof before | undefined;
    if (trace) trace.observeWriter(operation, () => {
      const now = finish ?? performance.now();
      const totals = atStart ?? (ahead ? this.occupancy(now) : {});
      const blockedByMs: WriterTiming["blockedByMs"] = {};
      for (const key of Object.keys(totals) as WriterOperation[]) {
        const delta = Math.round(totals[key]! - (before[key] ?? 0));
        if (delta > 0) blockedByMs[key] = delta;
      }
      return { ahead, waitMs: Math.round((start ?? now) - queued),
        runMs: start === undefined ? 0 : Math.round(now - start), blockedByMs };
    });
    const result = this.tail.then(async () => {
      start = performance.now();
      if (trace && ahead) atStart = this.occupancy(start);
      this.active = { operation, start };
      try {
        if (trace && operation === "claim") trace.enter("sqliteClaim");
        return await work();
      } finally {
        finish = performance.now();
        this.occupied[operation] = (this.occupied[operation] ?? 0) + (finish - start);
        this.active = undefined;
        this.depth--;
      }
    });
    this.tail = result.then(() => {}, () => {});
    return result;
  }
}

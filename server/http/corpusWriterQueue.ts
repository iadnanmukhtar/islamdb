import type { CacheClaimTrace } from "./cacheClaimTrace.js";

export type WriterOperation = "claim" | "publish" | "staticClaim" | "staticPublish" | "trim" | "discard" | "invalidate" |
  "renew" | "cleanup" | "registerLegacy" | "publishEdit" | "forgetEdit" | "statement" | "transaction";

export class HtmlClaimQueueFull extends Error {}
const maxWriterDepthForClaims = 32;

export type WriterTiming = {
  ahead: number;
  waitMs: number;
  runMs: number;
  blockedByMs: Partial<Record<WriterOperation, number>>;
};

// One active writer, with separate FIFO lanes for static fills and ordinary work.
// Cumulative occupancy lets a request measure
// only the portion of preceding work that overlaps its own wait.
export class CorpusWriterQueue {
  private ordinary = new Set<() => void>();
  private pinned = new Set<() => void>();
  private pinnedDepth = 0;
  private depth = 0;
  private htmlClaims = new Map<string, Promise<unknown>>();
  private occupied: Partial<Record<WriterOperation, number>> = {};
  private active?: { operation: WriterOperation; start: number };

  // A slow active transaction can hold up a new claim even with few waiters.
  isBacklogged() {
    return this.depth >= maxWriterDepthForClaims ||
      (this.active !== undefined && performance.now() - this.active.start >= 500);
  }

  async admitHtmlClaim<T>(key: string, submit: () => Promise<T>, trace?: CacheClaimTrace, pinned = false) {
    const preceding = this.htmlClaims.get(key);
    if (preceding) {
      // Re-read the row after the claim, including ownership and edit fences.
      // A disconnected or failed owner must not prevent this reader trying.
      trace?.enter("sharedBuild");
      await preceding.catch(() => {});
      return undefined;
    }
    if ((pinned ? this.pinnedDepth : this.depth) >= maxWriterDepthForClaims) throw new HtmlClaimQueueFull();
    const claim = submit();
    this.htmlClaims.set(key, claim);
    try {
      return await claim;
    } finally {
      this.htmlClaims.delete(key);
    }
  }

  private occupancy(now: number) {
    const totals = { ...this.occupied };
    if (this.active) {
      const { operation, start } = this.active;
      totals[operation] = (totals[operation] ?? 0) + (now - start);
    }
    return totals;
  }

  enqueue<T>(operation: WriterOperation, work: () => Promise<T>, trace?: CacheClaimTrace) {
    const pinned = operation === "staticClaim" || operation === "staticPublish";
    const ahead = this.depth++;
    if (pinned) this.pinnedDepth++;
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
    const turn = new Promise<void>(resume => {
      if (!ahead) resume();
      else (pinned ? this.pinned : this.ordinary).add(resume);
    });
    return turn.then(async () => {
      start = performance.now();
      if (trace && ahead) atStart = this.occupancy(start);
      this.active = { operation, start };
      try {
        if (trace && (operation === "claim" || operation === "staticClaim")) trace.enter("sqliteClaim");
        return await work();
      } finally {
        finish = performance.now();
        this.occupied[operation] = (this.occupied[operation] ?? 0) + (finish - start);
        this.active = undefined;
        this.depth--;
        if (pinned) this.pinnedDepth--;
        // Give static work the next turn after ordinary work. Alternate when
        // both lanes remain busy, including after a rejected transaction.
        const next = this.ordinary.size && (pinned || !this.pinned.size) ? this.ordinary : this.pinned;
        const resume = next.values().next().value;
        if (resume) {
          next.delete(resume);
          resume();
        }
      }
    });
  }
}

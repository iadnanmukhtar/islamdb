import type { WriterOperation, WriterTiming } from "./corpusWriterQueue.js";

// One timeline per HTML request. Include the active interval when a slow
// warning fires, even if the SQLite operation has not yet returned.
export type CachePhase =
  | "open" | "sqliteRead" | "decode" | "discard"
  | "writerQueue" | "sqliteClaim" | "otherBuilder" | "sharedBuild"
  | "render" | "publish";

export class CacheClaimTrace {
  private phase: CachePhase = "open";
  private started = performance.now();
  private totals: Partial<Record<CachePhase, number>> = {};
  connectedAtBuild: boolean | null = null;

  private writers = new Map<WriterOperation, () => WriterTiming>();

  observeWriter(operation: WriterOperation, snapshot: () => WriterTiming) {
    this.writers.set(operation, snapshot);
  }

  enter(phase: CachePhase) {
    const now = performance.now();
    this.totals[this.phase] = (this.totals[this.phase] ?? 0) + now - this.started;
    this.phase = phase;
    this.started = now;
  }

  snapshot() {
    const ms = { ...this.totals };
    ms[this.phase] = (ms[this.phase] ?? 0) + performance.now() - this.started;
    for (const phase of Object.keys(ms) as CachePhase[]) ms[phase] = Math.round(ms[phase]!);
    return { phase: this.phase, phaseMs: ms, connectedAtBuild: this.connectedAtBuild,
      writer: Object.fromEntries(Array.from(this.writers, ([operation, snapshot]) => [operation, snapshot()])) };
  }
}

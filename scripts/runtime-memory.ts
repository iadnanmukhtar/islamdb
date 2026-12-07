import { constants, PerformanceObserver } from "node:perf_hooks";
import { getHeapStatistics } from "node:v8";
import { isMainThread } from "node:worker_threads";
import { settings } from "./config.ts";

type PerformanceEntryWithGcKind = { detail: { kind: number } };

export function startMemoryLog(service: "api" | "reader") {
  if (!isMainThread || !settings.logging.emitRuntimeMemory || process.env.ISLAMDB_PREFLIGHT === "1") return;

  let majorGcCount = 0;
  let lastMajorGc: { uptimeSeconds: number; heapUsed: number } | null = null;
  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      if ((entry as typeof entry & PerformanceEntryWithGcKind).detail.kind === constants.NODE_PERFORMANCE_GC_MAJOR) {
        majorGcCount++;
        // The observer runs after GC. Allocations can resume before this reading.
        lastMajorGc = { uptimeSeconds: Math.round(process.uptime()), heapUsed: process.memoryUsage().heapUsed };
      }
    }
  });
  observer.observe({ entryTypes: ["gc"] });
  function sample() {
    console.info(JSON.stringify({
      timestamp: new Date().toISOString(), event: "runtime_memory", service, pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()), ...process.memoryUsage(),
      heapLimit: getHeapStatistics().heap_size_limit, majorGcCount, lastMajorGc,
    }));
  }
  sample();
  setInterval(sample, 30_000).unref();
}

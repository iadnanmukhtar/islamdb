// Durations are cumulative per operation. Parallel operations can overlap.
export type RequestTimings = Record<string, { ms: number; count: number }>;

export function addTiming(timings: RequestTimings | undefined, name: string, ms: number, count = 1) {
  if (!timings) return;
  const metric = timings[name] ??= { ms: 0, count: 0 };
  metric.ms += ms;
  metric.count += count;
}

export function timingHeader(timings: RequestTimings) {
  return Object.entries(timings).map(([name, value]) =>
    name + ";dur=" + value.ms.toFixed(1) + ';desc="' + value.count + '"').join(", ");
}

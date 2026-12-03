export type Revision = Date | string | number | null | undefined;

export function latestRevision(values: Revision[]) {
  const now = Date.now();
  let latest = 0;
  for (const value of values) {
    if (value == null) continue;
    const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
    if (time > latest && time <= now) latest = time;
  }
  return latest ? new Date(latest).toISOString() : undefined;
}

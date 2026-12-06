// This function also runs in the standalone reflection widget's inline script.
export function formatActivityTime(timestamp?: string | number | Date, publicationDate?: string) {
  const value = publicationDate ? publicationDate + "T12:00:00Z" : timestamp;
  if (value == null) return;
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return;

  const age = Date.now() - date.getTime();
  let label: string;
  if (!publicationDate && age >= 0 && age < 86400000) {
    label = age < 3600000
      ? Math.max(1, Math.floor(age / 60000)) + "m ago"
      : Math.floor(age / 3600000) + "h ago";
  } else {
    label = date.toLocaleDateString("en-US", {
      month: "short", day: "numeric", ...(publicationDate && { year: "numeric" }),
    });
  }
  return { label, title: date.toLocaleString(), datetime: publicationDate || date.toISOString() };
}

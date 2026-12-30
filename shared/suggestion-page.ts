export const suggestionLimit = 25;
export type SuggestionPage<T> = { items: T[]; next: number | null; more: number };

// Look ahead one page so the last button can name the exact remaining count.
export function suggestionPage<T>(rows: T[], offset: number, next = offset + suggestionLimit): SuggestionPage<T> {
  const more = Math.min(suggestionLimit, Math.max(0, rows.length - suggestionLimit));
  return { items: rows.slice(0, suggestionLimit), next: more ? next : null, more };
}

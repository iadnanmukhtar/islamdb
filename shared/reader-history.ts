import { cleanSearchQuery } from "./search-query.js";

export type ReaderHistory = { searches: string[]; page?: number };

export function validPage(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 604;
}

export function recentSearches(entries: unknown[]) {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const value of entries) {
    if (typeof value !== "string" || value.length > 4096 || !/^\/(?:quran)?\?/.test(value)) continue;
    const url = new URL(value, "https://localhost");
    const text = cleanSearchQuery(url.searchParams.get("q") ?? "");
    const query = text.toLowerCase();
    if (!query || seen.has(query)) continue;
    seen.add(query);
    url.searchParams.set("q", text);
    result.push(url.pathname + url.search);
    if (result.length === 6) break;
  }
  return result;
}

export function readerHistory(input?: Partial<ReaderHistory> | null): ReaderHistory {
  return {
    searches: recentSearches(Array.isArray(input?.searches) ? input.searches : []),
    page: validPage(input?.page) ? input.page : undefined,
  };
}

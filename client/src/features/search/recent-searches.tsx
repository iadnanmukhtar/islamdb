import { visibleSearchParams } from "./search-params";
import { createEffect, createSignal, For, Show } from "solid-js";
import "./recent-searches.css";

export function RecentSearches(p: { current?: string; onSelect?: () => void }) {
  const [recent, setRecent] = createSignal<string[]>([]);
  createEffect(() => {
    const current = p.current;
    try {
      const key = "hadithdb.recentSearches.v1",
        history: string[] = [],
        seen = new Set<string>();
      const stored = JSON.parse(localStorage.getItem(key) || "[]");
      const entries = Array.isArray(stored) ? stored : [];
      for (const value of [current, ...entries]) {
        if (typeof value !== "string" || !URL.canParse(value, location.origin)) continue;
        const url = new URL(value, location.origin),
          q = url.searchParams.get("q")?.trim().toLowerCase();
        if (
          url.origin !== location.origin ||
          !["/", "/quran"].includes(url.pathname) ||
          !q ||
          seen.has(q)
        )
          continue;
        seen.add(q);
        history.push(url.pathname + url.search);
        if (history.length === 6) break;
      }
      setRecent((current ? history.slice(1) : history).map(entry => {
        const url = new URL(entry, location.origin);
        return url.pathname + "?" + visibleSearchParams(url.search);
      }));
      if (current) localStorage.setItem(key, JSON.stringify(history));
    } catch {
      setRecent([]);
    }
  });
  return (
    <Show when={recent().length}>
      <nav class="recent-searches" aria-label="Recent searches">
        Recent searches
        <For each={recent()}>
          {(href) => (
            <a class="ux-pill" href={href} dir="auto" onClick={e => {
              if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) p.onSelect?.();
            }}>
              {new URL(href, location.origin).searchParams.get("q")}
            </a>
          )}
        </For>
      </nav>
    </Show>
  );
}

import { cleanSearchQuery } from "../../../../shared/search-query";
import { historyFor } from "../account/reader-history";
import { auth } from "../../shared/data";
import { signedInUser } from "../account/google-sign-in";
import { visibleSearchParams } from "./search-params";
import { createEffect, onCleanup, createMemo, createSignal, For, Show } from "solid-js";
import "./recent-searches.css";

export function RecentSearches(p: { current?: string; onSelect?: () => void }) {
  const [entries, setEntries] = createSignal<string[]>([]);
  const owner = createMemo(() => {
    signedInUser();
    return auth()?.uid;
  });
  createEffect(() => {
    const uid = owner();
    const current = p.current;
    let active = true;
    onCleanup(() => { active = false; });
    setEntries([]);
    void historyFor(uid, current ? { search: current } : undefined).then(history => {
      if (active && uid === auth()?.uid) setEntries(history.searches);
    });
  });
  const recent = createMemo(() => {
    const current = p.current && cleanSearchQuery(new URL(p.current, "https://localhost").searchParams.get("q") ?? "").toLowerCase();
    return entries().flatMap(entry => {
      const url = new URL(entry, location.origin);
      if (current && url.searchParams.get("q")?.toLowerCase() === current) return [];
      return [url.pathname + "?" + visibleSearchParams(url.search)];
    });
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

import { For, Show, createEffect } from "solid-js";
import type { SearchGroup } from "../notebook/note-search";

export function FindResults(p: {
  groups: SearchGroup[];
  index: number;
  select: (index: number) => void;
}) {
  let list!: HTMLDivElement;
  createEffect(() => {
    const index = p.index;
    const groups = p.groups;
    queueMicrotask(() => {
      const row =
        list.children[groups.findIndex((g) => index >= g.start && index < g.start + g.hits.length)];
      row?.scrollIntoView({ block: "nearest" });
    });
  });
  return (
    <div class="notebook-find-results" ref={list}>
      <For each={p.groups}>
        {(group) => {
          const hit = () => group.hits[p.index - group.start];
          return (
            <button type="button" aria-current={!!hit()} onClick={() => p.select(group.start)}>
              <span dir="auto">
                {group.note.title || group.note.source_title || "Untitled note"}
              </span>
              <span>{group.hits.length}</span>
              <Show when={hit()}>
                {(match) => (
                  <small dir="auto">
                    {match().from > 45 && "…"}
                    {group.body.slice(Math.max(0, match().from - 45), match().from)}
                    <mark>{group.body.slice(match().from, match().to)}</mark>
                    {group.body.slice(match().to, match().to + 45)}
                    {match().to + 45 < group.body.length && "…"}
                  </small>
                )}
              </Show>
            </button>
          );
        }}
      </For>
    </div>
  );
}

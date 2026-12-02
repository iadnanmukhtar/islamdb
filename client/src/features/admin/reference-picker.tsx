import { createEffect, createResource, createSignal, For, onCleanup, Show } from "solid-js";
import { json, type Row } from "../../shared/data";

export function ReferencePicker(p: {
  label: string;
  value: string;
  disabled: boolean;
  exclude?: string;
  change: (value: string) => void;
  select: (value: string, id: number) => void;
}) {
  const [filtersOpen, setFiltersOpen] = createSignal(false);
  const [books, setBooks] = createSignal<string[]>([]);
  const [grade, setGrade] = createSignal("");
  const [query, setQuery] = createSignal("");
  const [filters] = createResource(filtersOpen, () => json("/admin/content/hadith-picker/filters"));
  createEffect(() => {
    const params = new URLSearchParams({ q: p.value.trim(), exclude: p.exclude || "" });
    for (const book of books()) params.append("book", book);
    if (grade()) params.set("grade", grade());
    setQuery("");
    if (!params.get("q") && !books().length && !grade()) return;
    const timer = setTimeout(() => setQuery(params.toString()), 200);
    onCleanup(() => clearTimeout(timer));
  });
  const [hits] = createResource(() => query() || false,
    async params => json("/admin/content/hadith-picker?" + params) as Promise<Row[]>);
  return <div class="hadith-reference-picker">
    <label>{p.label}<input type="search" value={p.value} disabled={p.disabled} dir="auto"
      placeholder="Search text or reference…" onInput={e => p.change(e.currentTarget.value)}/></label>
    <button class="content-editor-trigger" type="button" title="Filter sources" aria-label="Filter sources"
      aria-expanded={filtersOpen()} onClick={() => setFiltersOpen(!filtersOpen())}><i class="bi bi-funnel"/></button>
    <Show when={filtersOpen()}>
      <label>Collections<select multiple onChange={e => setBooks(Array.from(e.currentTarget.selectedOptions, o => o.value))}>
        <For each={filters.error ? [] : filters()?.books}>{b => <option value={b.value} selected={books().includes(b.value)}>{b.label || b.arabic}</option>}</For>
      </select></label>
      <label>Grade<select onChange={e => setGrade(e.currentTarget.value)}><option value="">All grades</option>
        <For each={filters.error ? [] : filters()?.grades}>{g => <option value={g.value} selected={grade() === String(g.value)}>{g.label || g.arabic}</option>}</For>
      </select></label>
      <Show when={filters.error}><small role="status">Could not load filters.</small></Show>
    </Show>
    <Show when={query() && !hits.loading}>
      <Show when={!hits.error} fallback={<small role="status">Search unavailable. Enter an exact reference.</small>}>
        <For each={hits()} fallback={<small>No matching hadiths.</small>}>{hit =>
          <button type="button" class="hadith-picker-result" dir="auto" disabled={p.disabled}
            onClick={() => p.select(String(hit.ref).replace(/^\//, ""), Number(hit.id))}>
            <strong>{hit.ref}</strong> {String(hit.fragment || hit.label || "").replace(/<[^>]*>/g, "")}
          </button>
        }</For>
      </Show>
    </Show>
  </div>;
}

import { quranSources, studyFilter } from "../../../../shared/study-search";
import { CountPill } from "../../shared/count-pill";
import { For, Show } from "solid-js";
import { FilterSearch } from "../../shared/filter-search";
export const sources = [
  ["quran", "Quran"],
  ["tafsir", "Tafsir"],
  ["translations", "Translation", "Translations"],
  ["hadith", "Hadith"],
  ["sharh", "Sharh", "Sharḥ"],
  ["sirah", "History", "History & Sirah"],
  ["blog", "Blog"],
  ["community", "Community"],
];
const parentSource: Record<string, string> = {
  "Hadith Book Groups": "hadith",
  "Hadith Books": "hadith",
  "Sharh Books": "sharh",
  "Ayah Study": "tafsir",
  "Tafsir Book Groups": "tafsir",
  "Tafsir Books": "tafsir",
  Translations: "translations",
  "History Books": "sirah",
};

export type Option = { value: string; label: string; path?: string };
export type Section = { title: string; field: string; options: Option[] };
export type Filter = Option & { field: string };
export const broad: Filter[] = sources.map(([value, label]) => ({
  value,
  label,
  field: "b",
}));
export const quranScopeFilters = broad.filter(f => quranSources.includes(f.value));
export const headingsOnly: Filter = { field: "headings", value: "1", label: "Headings only" };
export const filterKeys = ["b", "tafsir", "book", "corpus", "category", headingsOnly.field];
export function searchFilters(params: URLSearchParams, pathname: string): Filter[] {
  const filters = filterKeys.flatMap(field =>
    field === headingsOnly.field
      ? (params.get(field) === headingsOnly.value ? [headingsOnly] : [])
      : params.getAll(field).map(value => ({ field, value, label: value === "ayah_study" ? "Ayah Study" : value }))
  );
  return filters.every(f => f.field === headingsOnly.field) && /^\/quran\/?$/.test(pathname)
    ? [...quranScopeFilters, ...filters] : filters;
}

export function isQuranScope(filters: Filter[]) {
  const scopes = filters.filter(f => f.field !== headingsOnly.field);
  return scopes.length > 0 && scopes.every(f =>
    f.field === "tafsir" || (f.field === "b" && (quranSources.includes(f.value) || !!studyFilter(f.value)))
  );
}
const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function toggleFilter(
  selected: Filter[],
  sections: Section[],
  option: Filter,
  section = "",
): Filter[] {
  if (
    selected.some((f) => f.field === option.field && f.value === option.value)
  ) {
    return selected.filter(
      (f) => f.field !== option.field || f.value !== option.value,
    );
  }
  let keep = selected;
  if (option.field === "b" && option.value === "tafsir") keep = keep.filter(f => !studyFilter(f.value));
  else if (studyFilter(option.value)) keep = keep.filter(f => f.value !== "ayah_study" && f.value !== "tafsir");
  if (option.field === "tafsir")
    keep = keep.filter((f) => !["tafsir", "translations"].includes(f.value));
  if (option.field === "b" && ["tafsir", "translations"].includes(option.value))
    keep = keep.filter((f) => f.field !== "tafsir");
  const sharhs = sections.find((g) => g.title === "Sharh Books")?.options || [];
  if (section === "Sharh Books") keep = keep.filter((f) => f.value !== "sharh");
  if (option.value === "sharh")
    keep = keep.filter((f) => !sharhs.some((o) => o.value === f.value));
  return [...keep, option];
}

export function SearchFilters(p: {
  sections: Section[];
  activeFirst?: boolean;
  find: string;
  setFind: (value: string) => void;
  has: (field: string, value: string) => boolean;
  toggle: (option: Filter, section?: string) => void;
  error: unknown;
  retry: () => void;
}) {
  const active = (group: Section) => p.has("b", parentSource[group.title]) ||
    group.options.some(option => p.has(group.field, option.value));
  const groups = () => {
    const selected = broad.filter(source => p.has(source.field, source.value));
    if (selected.length === 1)
      return p.sections.filter(group => parentSource[group.title] === selected[0].value);
    return p.activeFirst
      ? [...p.sections].sort((a, b) => Number(active(b)) - Number(active(a)))
      : p.sections;
  };
  function checkbox(o: Option, field: string, section?: string) {
    return (
      <label class="command-search-book-option" title={o.label}>
        <input
          type="checkbox"
          class="form-check-input"
          value={o.value}
          checked={p.has(field, o.value)}
          onChange={() => p.toggle({ ...o, field }, section)}
        />
        <span>{o.label}</span>
      </label>
    );
  }
  return (
    <>
      <FilterSearch
        value={p.find}
        label="Filter books and sources"
        placeholder="Filter books and sources"
        onChange={p.setFind}
      />
      <div class="command-search-source-options">
        <For
          each={broad.filter(
            (o) =>
              normalize(o.label).includes(normalize(p.find)),
          )}
        >
          {(o) => checkbox(o, "b")}
        </For>
      </div>
      <div class="command-search-heading-filter">
        {checkbox(headingsOnly, headingsOnly.field)}
      </div>
      <Show when={p.error}>
        <button type="button" onClick={p.retry}>
          Retry loading books
        </button>
      </Show>
      <For each={groups()}>
        {(group) => {
          const options = () =>
            group.options
              .filter((o) =>
                normalize(o.label + " " + o.value).includes(normalize(p.find)),
              )
              .sort(
                (a, b) =>
                  Number(p.has(group.field, b.value)) -
                  Number(p.has(group.field, a.value)),
              );
          const count = () =>
            group.options.filter((o) => p.has(group.field, o.value)).length;
          return (
            <details
              class="command-search-filter-details command-search-filter-group"
              data-source={group.title === "Ayah Study" ? "study" : undefined}
              hidden={!!p.find && !options().length}
              open={(!!p.find && options().length > 0) || active(group)}
            >
              <summary>
                <span>{group.title}</span>
                <CountPill class={"command-search-filter-count" + (count() ? "" : " is-empty")}>{count()}</CountPill>
              </summary>
              <div class="command-search-book-list">
                <For each={options()}>
                  {(o) => checkbox(o, group.field, group.title)}
                </For>
              </div>
            </details>
          );
        }}
      </For>
    </>
  );
}

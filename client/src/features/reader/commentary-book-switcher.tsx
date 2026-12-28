import { FilterSearch, InlineFilter } from "../../shared/filter-search";
import { type JSX, createEffect, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "../../shared/icon";
import { normalizeContentFilter } from "../quran/quran-toc";
import "./commentary-book-switcher.css";

export type CommentaryChoice = {
  alias: string;
  label: string;
  href: string;
  search?: string;
  author?: string;
  authorAr?: string;
  arabic?: string;
  language?: "en" | "ar";
  size?: string;
};

export function CommentaryBookSwitcher(p: {
  tafsir?: boolean;
  authorPicker?: boolean;
  tools?: JSX.Element;
  translation?: boolean;
  headingsBar?: HTMLElement;
  choices: CommentaryChoice[];
  onSelect?: (choice: CommentaryChoice) => void;
  alias: string;
  title: string;
  passage: string;
}) {
  let container!: HTMLDivElement;
  let picker!: HTMLDetailsElement;
  let books!: HTMLElement;
  const [filter, setFilter] = createSignal("");
  const [language, setLanguage] = createSignal<"en" | "ar">("en");
  const current = () => p.choices.find(work => work.alias === p.alias);
  const activeLanguage = () => p.tafsir && !filter().trim() ? language() : undefined;
  const choices = () => {
    const group = activeLanguage();
    const query = normalizeContentFilter(filter());
    return p.choices.filter(work => {
      if (group && work.language !== group) return false;
      if (!query) return true;
      const fields = [work.label, work.alias, work.search, work.author, work.authorAr, work.arabic];
      return normalizeContentFilter(fields.join(" ")).includes(query);
    });
  };
  function filterBooks(value: string) {
    setFilter(value);
    books.scrollTop = 0;
  }
  createEffect(() => {
    void p.passage;
    setLanguage(current()?.language || "en");
    setFilter("");
    if (picker) picker.open = false;
  });
  createEffect(() => {
    const dialog = container.closest("dialog");
    const bars = dialog ? [dialog, container] : [document.querySelector(".unlocked-header"), p.headingsBar];
    const position = () => {
      if (dialog) {
        const space = dialog.getBoundingClientRect().bottom - container.getBoundingClientRect().bottom;
        container.style.setProperty("--book-switch-space", space + "px");
      } else {
        const top = bars.reduce((height, bar) => height + (bar?.getBoundingClientRect().height || 0), 0);
        container.style.setProperty("--commentary-switcher-top", top + "px");
      }
    };
    const resize = new ResizeObserver(position);
    for (const bar of bars) if (bar) resize.observe(bar);
    position();
    onCleanup(() => resize.disconnect());
  });
  onMount(() => {
    const outside = (event: Event) => {
      if (!picker.open || !(event.target instanceof Node) || picker.contains(event.target)) return;
      // WebKit focuses the enclosing dialog between a tap inside the picker and its click.
      if (event.type === "focusin" && event.target === picker.closest("dialog")) return;
      picker.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    onCleanup(() => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    });
  });
  return <div ref={container} class="commentary-book-switcher">
    <details ref={picker} class="book-switch-picker" classList={{"tafsir-picker": p.tafsir, "sharh-picker": !p.tafsir && !p.translation, "quran-translation-picker": p.translation}}
      onToggle={() => {if (!picker.open) setFilter("");}}
      onKeyDown={event => {
        if (event.key === "Escape" && picker.open) {
          event.preventDefault();
          picker.open = false;
          picker.querySelector("summary")?.focus();
        }
      }}>
      <summary class="book-switch-summary"><Icon name={p.translation ? "translate" : p.tafsir ? "tafsir" : "book"}/><span>{p.translation ? "Switch translation" : p.tafsir ? "Switch tafsir" : "Switch explanation"}</span>
        <strong dir="auto">{p.authorPicker ? current()?.label || p.title : p.title}</strong><Icon name="chevron-down"/></summary>
      <div class="h-menu-scroller">
        <div class="book-switch-filters">
          <Show when={p.tafsir} fallback={
            <FilterSearch placeholder={p.authorPicker ? "Search authors or works" : "Search books"}
              label={p.translation ? "Filter translations" : "Filter explanations"}
              clearLabel="Clear book search" value={filter()} onChange={filterBooks} />
          }>
            <InlineFilter label="Filter tafsirs" placeholder="Filter all tafsirs"
              clearLabel="Clear book search" value={filter()} onChange={filterBooks}>
              <div class="btn-group" role="group" aria-label="Tafsir language">
                <For each={["en", "ar"] as const}>{code =>
                  <button type="button" class="btn btn-sm btn-outline-secondary"
                    classList={{active: activeLanguage() === code}}
                    aria-pressed={activeLanguage() === code}
                    title={code === "en" ? "English and bilingual tafsirs" : "Arabic-only tafsirs"}
                    onClick={() => { setLanguage(code); filterBooks(""); }}>
                    {code === "en" ? "English" : "Arabic"}
                  </button>
                }</For>
              </div>
            </InlineFilter>
          </Show>
        </div>
        <nav ref={books} class="btn-group h-menu" aria-label={p.translation ? "Available translations" : p.tafsir ? "Available tafsirs" : "Available explanations"}>
          <For each={choices()} fallback={<p role="status">{p.translation ? "No matching translations." : p.tafsir ? "No matching tafsirs." : "No matching explanations."}</p>}>{work => {
            const size = ({sm:"Small",md:"Medium",lg:"Large"} as Record<string,string>)[work.size || ""];
            return <a class="btn book-switch-item" classList={{active:work.alias === p.alias}} aria-current={work.alias === p.alias ? "page" : undefined}
              href={work.href} onClick={event => {
                if (p.onSelect && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
                  event.preventDefault();
                  p.onSelect(work);
                }
                picker.open = false;
              }}>{work.label}
              <Show when={size}><span class="commentary-book-size" data-size={work.size} role="img" aria-label={size+" tafsir"} title={size+" tafsir"}/></Show>
            </a>;
          }}</For>
        </nav>
      </div>
    </details>
    {p.tools}
  </div>;
}

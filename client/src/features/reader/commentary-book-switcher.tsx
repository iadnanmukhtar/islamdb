import { createEffect, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "../../shell/unlocked-shell";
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
  translation?: boolean;
  headingsBar?: HTMLElement;
  choices: CommentaryChoice[];
  onSelect?: (choice: CommentaryChoice) => void;
  alias: string;
  title: string;
  passage: string;
}) {
  let container!: HTMLDivElement;
  let picker!: HTMLDetailsElement, search!: HTMLInputElement;
  const [filter, setFilter] = createSignal("");
  const [language, setLanguage] = createSignal<"en" | "ar">("en");
  const current = () => p.choices.find(work => work.alias === p.alias);
  const choices = () => p.choices.filter(work =>
    (!p.tafsir || filter().trim() || work.language === language()) &&
    normalizeContentFilter([work.label,work.alias,work.search,work.author,work.authorAr,work.arabic].join(" "))
      .includes(normalizeContentFilter(filter())));
  createEffect(() => {
    void p.passage;
    setLanguage(current()?.language || "en");
    setFilter("");
    if (picker) picker.open = false;
  });
  createEffect(() => {
    const header = document.querySelector(".unlocked-header");
    const bars = [header, p.headingsBar];
    const position = () => container.style.setProperty("--commentary-switcher-top",
      bars.reduce((height, bar) => height + (bar?.getBoundingClientRect().height || 0), 0) + "px");
    const resize = new ResizeObserver(position);
    for (const bar of bars) if (bar) resize.observe(bar);
    position();
    onCleanup(() => resize.disconnect());
  });
  onMount(() => {
    const outside = (event: Event) => {
      if (picker.open && event.target instanceof Node && !picker.contains(event.target)) picker.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    onCleanup(() => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    });
  });
  return <div ref={container} class="commentary-book-switcher">
    <details ref={picker} class="book-switch-picker" classList={{"sharh-picker": !p.tafsir && !p.translation, "quran-translation-picker": p.translation}}
      onToggle={() => {if (!picker.open) setFilter("");}}
      onKeyDown={event => {
        if (event.key === "Escape" && picker.open) {
          picker.open = false;
          picker.querySelector("summary")?.focus();
        }
      }}>
      <summary class="book-switch-summary"><Icon name={p.translation ? "translate" : p.tafsir ? "tafsir" : "book"}/><span>{p.translation ? "Switch translation" : p.tafsir ? "Switch tafsir" : "Switch explanation"}</span>
        <strong dir="auto">{p.title}</strong><Icon name="chevron-down"/></summary>
      <div class="h-menu-scroller"><nav class="btn-group h-menu" aria-label={p.translation ? "Available translations" : p.tafsir ? "Available tafsirs" : "Available explanations"}>
        <Show when={p.tafsir}><button type="button" class="btn tafsir-carousel-language-switch"
          aria-label={language() === "en" ? "Showing English and bilingual tafsirs; switch to Arabic-only tafsirs" : "Showing Arabic-only tafsirs; switch to English and bilingual tafsirs"}
          onClick={() => { setFilter(""); setLanguage(language() === "en" ? "ar" : "en"); }}>{language() === "en" ? "En" : "Ar"}</button></Show>
        <div data-book-carousel-filter><div class="ux-rail-search"><Icon name="funnel"/>
          <input ref={search} type="search" aria-label={p.translation ? "Filter translations" : p.tafsir ? "Filter tafsirs" : "Filter explanations"} placeholder="Search books" value={filter()} onInput={e => setFilter(e.currentTarget.value)}/>
          <button type="button" aria-label="Clear book search" onClick={() => {setFilter("");search.focus();}}><Icon name="x-lg"/></button>
        </div></div>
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
      </nav></div>
    </details>
  </div>;
}

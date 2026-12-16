import { For, createSignal, onMount } from "solid-js";
import { Icon } from "../../shared/icon";

export type ColumnLanguage = "en" | "ar";

const languageKey = "hadithdb.readerLanguageColumns";

export function createReaderLanguage() {
  const [language, setLanguage] = createSignal<ColumnLanguage>();
  onMount(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(languageKey) || "{}");
      if (saved?.english === false && saved.arabic !== false) setLanguage("ar");
      if (saved?.arabic === false && saved.english !== false) setLanguage("en");
    } catch { /* Keep both languages available when storage is unavailable. */ }
  });
  function changeLanguage(value?: ColumnLanguage) {
    setLanguage(value);
    try {
      localStorage.setItem(languageKey, JSON.stringify({english: value !== "ar", arabic: value !== "en"}));
    } catch { /* The current reader still uses the selection. */ }
  }
  return [language, changeLanguage] as const;
}

export function LanguageColumnToggle(p: {
  language: ColumnLanguage;
  visible: boolean;
  label: string;
  disabled?: boolean;
  controls?: string;
  onToggle: () => void;
}) {
  return (
    <button type="button" class="language-column-toggle" dir={p.language === "ar" ? "rtl" : "ltr"}
      aria-label={p.label} title={p.label} aria-controls={p.controls}
      aria-pressed={p.visible} disabled={p.disabled} onClick={p.onToggle}>
      <span class="language-column-letter" aria-hidden="true" lang={p.language}>{p.language === "ar" ? "ض" : "A"}</span>
      <Icon name={p.visible ? "eye" : "eye-slash"} />
    </button>
  );
}

/** An unset selection shows both columns. Hiding the last one restores its counterpart. */
export function LanguageColumns(p: {
  label: string;
  only?: ColumnLanguage;
  onChange: (only?: ColumnLanguage) => void;
  controls?: string;
  keepLastVisible?: boolean;
}) {
  return (
    <div class="passage-language-controls book-language-controls" role="group" aria-label={p.label}>
      <For each={["en", "ar"] as const}>{lang => {
        const other = lang === "en" ? "ar" : "en";
        const shown = () => p.only !== other;
        const name = lang === "en" ? "English" : "Arabic";
        const lastVisible = () => p.keepLastVisible && p.only === lang;
        const label = () => lastVisible() ? name + " must remain visible" : (shown() ? "Hide " : "Show ") + name;
        return (
          <LanguageColumnToggle language={lang} visible={shown()} label={label()}
            controls={p.controls} disabled={lastVisible()} onToggle={() => p.onChange(shown() ? other : undefined)} />
        );
      }}</For>
    </div>
  );
}

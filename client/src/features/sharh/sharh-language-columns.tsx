import { createSignal, createComputed, For, Show, type JSX } from "solid-js";
import { LanguageColumns, type ColumnLanguage } from "../hadith/language-columns";

export function SharhLanguageColumns(p: {
  id: string;
  english?: string;
  arabic?: string;
  preferred?: ColumnLanguage;
  render: (language: ColumnLanguage, visible: () => ColumnLanguage[]) => JSX.Element;
}) {
  const [only, setOnly] = createSignal<ColumnLanguage>();
  createComputed(() => setOnly(p.preferred));
  const available = () => (["en", "ar"] as const).filter(lang =>
    (lang === "en" ? p.english : p.arabic)?.trim());
  const visible = () => available().filter(lang =>
    available().length === 1 || !only() || only() === lang);

  return (
    <>
      <Show when={available().length === 2}>
        <LanguageColumns label="Commentary languages" controls={p.id} only={only()} onChange={setOnly} />
      </Show>
      <div class="hadith-explanation-columns" id={p.id}>
        <For each={visible()}>{lang => p.render(lang, visible)}</For>
      </div>
    </>
  );
}

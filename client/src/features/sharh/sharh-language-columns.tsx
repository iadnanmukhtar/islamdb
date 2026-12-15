import { createSignal, For, Show, type JSX } from "solid-js";
import { LanguageColumns, type ColumnLanguage } from "../hadith/language-columns";

export type SharhLanguageSelection = {
  only: () => ColumnLanguage | undefined;
  onChange: (lang?: ColumnLanguage) => void;
  externalControls: () => boolean;
};

export function SharhLanguageColumns(p: {
  id: string;
  english?: string;
  arabic?: string;
  selection?: SharhLanguageSelection;
  render: (language: ColumnLanguage, visible: () => ColumnLanguage[]) => JSX.Element;
}) {
  const [local, setOnly] = createSignal<ColumnLanguage>();
  const only = p.selection?.only || local;
  const available = () => (["en", "ar"] as const).filter(lang =>
    (lang === "en" ? p.english : p.arabic)?.trim());
  const visible = () => available().filter(lang =>
    available().length === 1 || !only() || only() === lang);

  return (
    <>
      <Show when={!p.selection?.externalControls() && available().length === 2}>
        <LanguageColumns label="Commentary languages" controls={p.id} only={only()} onChange={p.selection?.onChange || setOnly} />
      </Show>
      <div class="hadith-explanation-columns" id={p.id}>
        <For each={visible()}>{lang => p.render(lang, visible)}</For>
      </div>
    </>
  );
}

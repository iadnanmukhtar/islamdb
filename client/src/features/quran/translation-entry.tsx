import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { FormSwitch } from "../../shared/form-switch";
import { createSignal, For, Show } from "solid-js";
import { Icon } from "../../shared/icon";
import type { Row } from "../../shared/data";
import { passageFragments } from "../reader/passage-text";

import { savePreference } from "../settings/preferences";

export function translationPreference() {
  const [preferred, setPreferred] = createSignal(defaultTranslationAlias);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal("");
  async function prefer(alias: string) {
    if (saving()) return;
    setSaving(true);
    setError("");
    try {
      await savePreference("translations", "preferredAlias", alias);
      setPreferred(alias);
    } catch {
      setError("The translation preference could not be saved.");
    } finally {
      setSaving(false);
    }
  }
  return { preferred, setPreferred, saving, error, setError, prefer };
}

export function TranslationBody(p: { entry: Row; prefix: string; preview?: boolean }) {
  return (
    <For each={["en", "ar", "ur"]}>
      {(lang) => {
        const suffix = lang === "ar" ? "" : "_" + lang;
        const text = () => p.entry["text" + suffix];
        const parts = () => passageFragments(
          p.preview ? (text()||"").replace(/\[\^[^\]]+\]/g, "") : text()||"",
          p.preview ? "" : p.entry["footnotes" + suffix],
          p.prefix + "-" + lang,
        );
        return (
          <Show when={text()}><InlineText block kind="commentary" id={p.entry.id} field={"text"+suffix}><div
            class="prose ayah-translation-text"
            classList={{ arabic: lang === "ar" }}
            lang={lang}
            dir={lang === "en" ? "ltr" : "rtl"}
            innerHTML={parts().body + parts().notes}
          /></InlineText></Show>
        );
      }}
    </For>
  );
}

export function TranslationEntry(p: {
  entry: Row;
  prefix: string;
  book?: Row;
  hiddenText?: boolean;
  toggle?: () => void;
  reorder?: { start(): void; end(): void; drop(): void; step(delta: number): void };
  saving: boolean;
  preferred: string;
  prefer: (alias: string) => Promise<void>;
}) {
  const [moving, setMoving] = createSignal(false);
  return (
    <details
      class="ayah-translation-entry reader-commentary"
      open={!p.hiddenText}
      onDragOver={e => { if (p.reorder && !p.hiddenText) e.preventDefault(); }}
      onDrop={e => { e.preventDefault(); if (!p.hiddenText) p.reorder?.drop(); }}
    >
      <summary onClick={e => { if (p.hiddenText && !(e.target as HTMLElement).closest("input,label,button")) e.preventDefault(); }}>
        <Icon name="chevron-right" />
        <strong>{p.entry.shortName_en || p.entry.alias}</strong>
        <Show when={p.reorder}>
          <button type="button" class="quran-translations-drag" title="Drag to reorder, or use the up and down arrow keys"
            aria-label={"Reorder " + p.entry.shortName_en} disabled={p.hiddenText || p.saving}
            aria-expanded={moving()} draggable={!p.hiddenText && !p.saving} onDragStart={e => {
              e.dataTransfer!.setData("text/plain", p.entry.alias);
              p.reorder!.start();
            }} onDragEnd={() => p.reorder!.end()} onClick={e => { e.preventDefault(); setMoving(!moving()); }}
            onKeyDown={e => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault(); p.reorder!.step(e.key === "ArrowUp" ? -1 : 1);
            }}>⠿</button>
          <Show when={moving() && !p.hiddenText}>
            <For each={[-1, 1]}>{delta => <button type="button" disabled={p.saving}
              aria-label={"Move " + p.entry.shortName_en + (delta < 0 ? " up" : " down")}
              onClick={e => { e.preventDefault(); p.reorder!.step(delta); }}>
              <Icon name={delta < 0 ? "chevron-up" : "chevron-down"}/>
            </button>}</For>
          </Show>
        </Show>
        <button
          type="button"
          disabled={p.saving || p.hiddenText}
          aria-pressed={p.preferred === p.entry.alias}
          aria-label={
            "Use " +
            p.entry.shortName_en +
            " as preferred translation"
          }
          onClick={(e) => {
            e.preventDefault();
            void p.prefer(p.entry.alias);
          }}
        >
          <Icon
            name={
              p.preferred === p.entry.alias
                ? "heart-fill"
                : "heart"
            }
          />
        </button>
        <Show when={p.toggle}>
          <FormSwitch wrapperClass="mb-0" title="Show this translation" aria-label={"Show " + p.entry.shortName_en}
            checked={!p.hiddenText} disabled={p.saving} onChange={e => {
              e.currentTarget.checked = !p.hiddenText;
              p.toggle?.();
            }} />
        </Show>
        <small>
          <span>{p.book?.fullAuthor || p.entry.authorShortName_en}</span>{" "}
          <span>{[p.entry.name_en, p.book?.deathLabel, p.book?.publication].filter(Boolean).join(", ")}</span>
        </small>
      </summary>
      <ContentEditor kind="commentary" id={p.entry.id} label="translation"/>
      <TranslationBody
        entry={p.entry}
        prefix={p.prefix}
      />
    </details>
  );
}

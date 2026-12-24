import { readerResource } from "../admin/reader-refresh";
import { QiraatNote } from "./qiraat-note";
import { createEffect, createSignal, For, onMount, Show } from "solid-js";
import { load, type Row } from "../../shared/data";
import { ilYasinHeadword, ilYasinRef } from "../../../../shared/dictionary-key";
import { ayahNumber } from "./quran-study-data";

type WordReading = {
  ayah: number;
  position: number;
  markdown?: string;
  word: string;
  excerpts?: { page:number; kind:string; text:string; summary?:string }[];
  sections: { label: string; lines: string[] }[];
};

export async function loadQiraat(path: string) {
  const {items} = await load(path) as {items: WordReading[]};
  const surah = path.split("/").at(-3);
  return items.map(item => surah + ":" + item.ayah === ilYasinRef && item.position === 3
    ? { ...item, word: ilYasinHeadword } : item);
}

export function createQiraat(verses: () => Row[]) {
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  const [data] = readerResource(
    () => {
      if (!ready() || !verses().length) return;
      const first = verses()[0].num;
      if (!ayahNumber(first)) return;
      return "/reader/quran/qiraat/" + first.replace(":", "/") + "/" +
        ayahNumber(verses()[verses().length - 1].num);
    },
    async path => {
      try {
        return await loadQiraat(path);
      } catch {
        return [];
      }
    },
  );
  return data;
}

export function AyahQiraat(p: { surah: string; items: WordReading[]; range: boolean; focus?: {ref:string} }) {
  const [choice, select] = createSignal<WordReading>();
  const selected = () => p.items.find(i => i.ayah === choice()?.ayah && i.position === choice()?.position) ?? p.items[0];
  createEffect(() => {
    const focus = p.focus;
    if (focus) select(p.items.find(i => [p.surah,i.ayah,i.position].join(":") === focus.ref));
  });
  return (
    <div class="ayah-qiraat" dir="rtl" lang="ar">
      <div class="d-flex flex-wrap gap-2 mb-2">
        <For each={p.items}>{item =>
          <button type="button" class="btn" classList={{ "btn-primary": selected() === item, "btn-outline-secondary": selected() !== item }} aria-pressed={selected() === item}
            aria-label={`الآية ${item.ayah}، الكلمة ${item.position} ${item.word}`}
            onClick={() => select(item)}>
            {p.range && <sup>{item.ayah} </sup>}
            {item.word || "الكلمة " + item.position}
          </button>
        }</For>
      </div>
      <Show when={selected()} keyed>{item =>
        <WordQiraatDetails surah={p.surah} item={item}/>
      }</Show>
    </div>
  );
}

function WordQiraatDetails(p: {surah:string; item:WordReading}) {
  const item = p.item;
  return (
    <>
      <Show when={item.sections.length || item.markdown}>
        <QiraatNote id={p.surah + ":" + item.ayah + ":" + item.position} markdown={item.markdown}
          label={`Edit Qira’at for ${p.surah}:${item.ayah} · ${item.word || item.position}`}>
          <For each={item.sections}>{section =>
            <div>
              <Show when={!section.label.startsWith("الحالة العامة")}>
                <strong>{section.label}</strong>
              </Show>
              <For each={section.lines}>{line => <div>{line}</div>}</For>
            </div>
          }</For>
        </QiraatNote>
      </Show>
      <For each={item.excerpts}>{note =>
        <aside class="qiraat-excerpt">
          <small>{note.kind} · فرش القراءات العشر · <span class="text-nowrap">ص {note.page}</span></small>
          <Show when={note.summary} fallback={<div>{note.text}</div>}>
            <div>{note.summary}</div>
            <details><summary>النص الكامل للملاحظة</summary>{note.text}</details>
          </Show>
        </aside>
      }</For>
    </>
  );
}

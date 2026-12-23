import { readerResource } from "../admin/reader-refresh";
import { QiraatNote } from "./qiraat-note";
import { createSignal, For, onMount, Show } from "solid-js";
import { load, type Row } from "../../shared/data";
import { ilYasinHeadword, ilYasinRef } from "../../../../shared/dictionary-key";
import { ayahNumber } from "./quran-study-data";

type Reading = {
  ayah: number;
  position: number;
  markdown?: string;
  word: string;
  sections: { label: string; lines: string[] }[];
};

export async function loadQiraat(path: string) {
  const items = (await load(path)).items as Reading[];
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

export function AyahQiraat(p: { surah: string; items: Reading[]; range: boolean }) {
  const [selected, select] = createSignal(p.items[0]);
  return (
    <div class="ayah-qiraat" dir="rtl" lang="ar">
      <div class="d-flex flex-wrap gap-2 mb-2">
        <For each={p.items}>{item =>
          <button type="button" class="btn btn-sm" aria-pressed={selected() === item}
            aria-label={`الآية ${item.ayah}، الكلمة ${item.position} ${item.word}`}
            onClick={() => select(item)}>
            {p.range && <sup>{item.ayah} </sup>}
            {item.word || "الكلمة " + item.position}
          </button>
        }</For>
      </div>
      <Show when={selected()} keyed>{item =>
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
      }</Show>
    </div>
  );
}

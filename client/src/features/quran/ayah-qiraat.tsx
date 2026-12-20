import { createResource, createSignal, For, onMount, Show } from "solid-js";
import { load, type Row } from "../../shared/data";
import { ayahNumber } from "./quran-study-data";

type Reading = {
  ayah: number;
  position: number;
  word: string;
  sections: { label: string; lines: string[] }[];
};

export function createQiraat(verses: () => Row[]) {
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  const [data] = createResource(
    () => {
      if (!ready() || !verses().length) return;
      const first = verses()[0].num;
      if (!ayahNumber(first)) return;
      return "/reader/quran/qiraat/" + first.replace(":", "/") + "/" +
        ayahNumber(verses()[verses().length - 1].num);
    },
    async path => {
      try {
        return (await load(path)).items as Reading[];
      } catch {
        return [];
      }
    },
  );
  return data;
}

export function AyahQiraat(p: { items: Reading[]; range: boolean }) {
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
      <For each={selected().sections}>{section =>
        <div>
          <Show when={!section.label.startsWith("الحالة العامة")}>
            <strong>{section.label}</strong>
          </Show>
          <For each={section.lines}>{line => <div>{line}</div>}</For>
        </div>
      }</For>
    </div>
  );
}

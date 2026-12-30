import { StudyNote } from "./irab-editor";
import { createMemo, createResource, createSignal, For, Show } from "solid-js";
import { dictionaryKey } from "../../../../shared/dictionary-key";
import type { GharibEntry } from "../../../../shared/gharib";
import { load } from "../../shared/data";
import { readerHref } from "../../shared/reader-link";
import { WordSelector } from "./word-selector";
import "./gharib.css";

function Explanation(p: { entry: GharibEntry; showWord: boolean }) {
  return <div data-study-entry={p.entry.entryId} dir="rtl" lang="ar">
    <Show when={p.showWord}>
      <strong class="text-primary">
        <Show when={p.entry.path} fallback={p.entry.text}>
          {path => <a href={readerHref(path())}>{p.entry.text}</a>}
        </Show>
      </strong>{"　"}
    </Show>
    <StudyNote id={p.entry.noteId} text={p.entry.meaning}>{text=><>{text()}<small>{p.entry.source}</small></>}</StudyNote>
  </div>;
}

function Explanations(p: { items: GharibEntry[] }) {
  return <article class="gharib-entry">
    <For each={p.items}>{(item, index) =>
      <Explanation entry={item} showWord={index() === 0 || dictionaryKey(item.text) !== dictionaryKey(p.items[0].text)}/>
    }</For>
  </article>;
}

function StudyList(p: { items: GharibEntry[] }) {
  const groups = new Map<string, GharibEntry[]>();
  for (const entry of p.items) {
    const key = entry.word ? String(entry.word) : dictionaryKey(entry.text);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(entry);
  }
  const items = [...groups.values()];
  const [selected, select] = createSignal<GharibEntry[] | null>(null);
  return <div class="gharib-list">
    <Show when={items.length > 1}>
      <WordSelector items={[null, ...items]} selected={selected()} select={item => select(item)}>
        {item => item ? item[0].text : "الكل"}
      </WordSelector>
    </Show>
    <For each={selected() ? [selected()!] : items}>{group => <Explanations items={group}/>}</For>
  </div>;
}

export function GharibStudy(p: {reference: string}) {
  const [data, {refetch}] = createResource(() => p.reference,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/gharib").catch(() => null));
  return <Show when={!data.loading} fallback="Loading…">
    <Show when={data()} keyed fallback={<button type="button" class="btn btn-link" onClick={() => refetch()}>Retry loading Gharib</button>}>
      {row => <StudyList items={row.items}/>}
    </Show>
  </Show>;
}

export function GharibDictionary(p: { items: GharibEntry[]; reference?: string }) {
  const refs = createMemo(() => [...new Set(p.items.map(i => i.ref))].sort((a,b) => a.localeCompare(b,"en",{numeric:true})));
  const [choice, choose] = createSignal<string>();
  const selected = () => choice() || (p.reference && refs().includes(p.reference) ? p.reference : refs()[0]);
  return <div class="gharib-list">
    <WordSelector references items={refs()} selected={selected()} select={ref => choose(ref)}>
      {ref => ref}
    </WordSelector>
    <Show when={selected()} keyed>{ref => <Explanations items={p.items.filter(i => i.ref === ref)}/>}</Show>
  </div>;
}

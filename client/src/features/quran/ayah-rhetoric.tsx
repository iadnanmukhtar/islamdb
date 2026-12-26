import { createResource, For, Show } from "solid-js";
import { load } from "../../shared/data";
import { AyahDisclosure, AyahSections } from "./ayah-disclosure";

type Note = { text: string; sources: { id: number; author: string | null; book: { name: string } | null }[] };

function heading(text: string) {
  const line = text.trim().split(/[\r\n]/, 1)[0];
  const question = line.indexOf("؟");
  if (question >= 0 && question < 125) return line.slice(0, question + 1);
  return line.length <= 90 && line !== text ? line : line.slice(0, 75).replace(/\s+\S*$/, "") + "…";
}

export function AyahRhetoric(p: { reference: string }) {
  const [entry, { refetch }] = createResource(() => p.reference,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/rhetoric").catch(() => null));
  return <Show when={!entry.loading} fallback="Loading…">
    <Show when={entry()} keyed fallback={<button type="button" class="btn btn-link" onClick={() => refetch()}>Retry loading rhetoric</button>}>
      {data => <>
      <AyahSections sections={data.sections} expandFirst/>
      <For each={data.items as Note[]}>{(note, index) => {
        const body = note.text.trim().replace(/\uf0b7/g, "•").replace(/\uf072/g, "ﷺ");
        const title = heading(body);
        const authors = new Set(note.sources.map(s => s.author || s.book?.name || "بدون مصدر"));
        return <AyahDisclosure entryId={"rhetoric_"+Math.min(...note.sources.map(s => s.id))} stacked open={!data.sections?.length && index() === 0} title={title} author={[...authors].join("، ")}>
          <div class="ayah-irab-plain">{body.startsWith(title) && body.length > title.length
            ? body.slice(title.length).trim() : body}</div>
        </AyahDisclosure>;
      }}</For></>}
    </Show>
  </Show>;
}

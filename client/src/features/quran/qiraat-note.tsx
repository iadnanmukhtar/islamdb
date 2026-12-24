import { readerResource } from "../admin/reader-refresh";
import { load } from "../../shared/data";
import { FeedbackMessage } from "../../shared/feedback-message";
import "./qiraat-note.css";
import { createSignal, For, Show, type ParentProps } from "solid-js";
import { Markdown } from "../../shared/text";
import { InlineText } from "../admin/inline-text";

export function QiraatNote(p: ParentProps<{ id: string; label: string; markdown?: string }>) {
  return (
    <InlineText block explicitSave kind="qiraat" id={p.id} field="note" label={p.label}>
      <Show when={p.markdown} fallback={p.children}>
        <Markdown text={p.markdown} arabic preserveLines />
      </Show>
    </InlineText>
  );
}

export function PageQiraatSource(p: {page:number}) {
  const [opened, setOpened] = createSignal(false);
  const [source, {refetch}] = readerResource(() => opened() && p.page,
    page => load("/reader/quran/mushaf-qiraat/" + page).catch(() => undefined));
  return (
    <details class="qiraat-original" dir="rtl" lang="ar" onToggle={e => e.currentTarget.open && setOpened(true)}>
      <summary>ملاحظات صفحة المصحف كاملة · {p.page}</summary>
      <Show when={opened() && !source.loading}>
        <Show when={source()} fallback={<FeedbackMessage error message="Couldn’t load page notes." retry={() => refetch()}/>}>
          {note => <>
            <a href={note().meta.source + "#page=" + note().sourcePage} target="_blank" rel="noopener noreferrer">
              {note().meta.title} · {note().meta.author}
            </a>
            <QiraatNote id={"page:" + p.page} label={"Edit Qira’at for page " + p.page} markdown={note().markdown}>
              <For each={[...note().farsh,...note().usul]}>{line => <div>{line}</div>}</For>
            </QiraatNote>
          </>}
        </Show>
      </Show>
    </details>
  );
}

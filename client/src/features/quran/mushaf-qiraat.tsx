import { readerResource } from "../admin/reader-refresh";
import { QiraatNote } from "./qiraat-note";
import { createUniqueId, For, onMount, Show } from "solid-js";
import { load } from "../../shared/data";
import { DialogHeading } from "../../shared/dialog-heading";
import { FeedbackMessage } from "../../shared/feedback-message";

type PageNotes = {
  meta: { title: string; author: string };
  sourcePage: number;
  markdown?: string;
  farsh: string[];
  usul: string[];
};

export function MushafQiraatDialog(p: { page: number; onClose: () => void }) {
  const titleId = createUniqueId();
  let dialog!: HTMLDialogElement;
  const [notes, { refetch }] = readerResource(
    () => p.page,
    async page => {
      try {
        return await load("/reader/quran/mushaf-qiraat/" + page) as PageNotes;
      } catch {
        return undefined;
      }
    },
  );
  onMount(() => dialog.showModal());

  return (
    <dialog ref={dialog} class="ui-dialog mushaf-qiraat" aria-labelledby={titleId}
      dir="ltr" lang="en" onClose={p.onClose}>
      <DialogHeading titleId={titleId} onClose={() => dialog.close()} autofocus>
        Qira’at · Page {p.page}
      </DialogHeading>
      <Show when={!notes.loading} fallback={<p role="status">Loading Qira’at notes…</p>}>
        <Show when={notes()} fallback={
          <FeedbackMessage error message="Couldn’t load Qira’at notes." retry={() => refetch()} />
        }>{data =>
          <div dir="rtl" lang="ar" class="mushaf-qiraat-text">
            <div class="text-body-secondary border-bottom pb-2 mb-2">
              {data().meta.title}
              <br />
              {data().meta.author} · ص {data().sourcePage.toLocaleString("ar-EG")}
            </div>
            <QiraatNote id={"page:" + p.page} markdown={data().markdown}
              label={"Edit Qira’at for page " + p.page}>
              {/* The source sometimes continues a sentence across the two arrays. */}
              <For each={[...data().farsh, ...data().usul]}>{line =>
                <p>{line === "من الأصول" ? <strong>{line}</strong> : line}</p>
              }</For>
            </QiraatNote>
          </div>
        }</Show>
      </Show>
    </dialog>
  );
}

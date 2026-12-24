import { readerResource } from "../admin/reader-refresh";
import { PageQiraatSource } from "./qiraat-note";
import { AyahQiraat, loadQiraat } from "./ayah-qiraat";
import { createUniqueId, For, onMount, Show } from "solid-js";
import { DialogHeading } from "../../shared/dialog-heading";
import { FeedbackMessage } from "../../shared/feedback-message";

async function pageReadings(references: string[]) {
  const ranges = new Map<string, number[]>();
  for (const ref of references) {
    const [surah, ayah] = ref.split(":");
    if (!ranges.has(surah)) ranges.set(surah, []);
    ranges.get(surah)!.push(Number(ayah));
  }
  // One range per surah, even on pages containing several short surahs.
  const groups = await Promise.all([...ranges].map(async ([surah, ayahs]) => {
    const items = await loadQiraat(`/reader/quran/qiraat/${surah}/${ayahs[0]}/${ayahs.at(-1)}`);
    return ayahs.map(ayah => ({
      surah, ayah, items: items.filter(item => item.ayah === ayah),
    })).filter(group => group.items.length);
  }));
  return groups.flat();
}

export function MushafQiraatDialog(p: { page: number; references: string[]; onClose: () => void }) {
  const titleId = createUniqueId();
  const [rules, { refetch }] = readerResource(
    () => p.references,
    refs => pageReadings(refs).catch(() => undefined),
  );
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());

  return (
    <dialog ref={dialog} class="ui-dialog mushaf-qiraat" aria-labelledby={titleId}
      dir="ltr" lang="en" onClose={p.onClose}>
      <DialogHeading titleId={titleId} onClose={() => dialog.close()} autofocus>
        Qira’at · Page {p.page}
      </DialogHeading>
      <Show when={!rules.loading} fallback={<p role="status">Loading rules…</p>}>
        <Show when={rules()} fallback={
          <FeedbackMessage error message="Couldn’t load word rules." retry={() => refetch()} />
        }>{groups =>
          <For each={groups()} fallback={<p>No word rules for this page.</p>}>{group =>
            <section class="border-bottom mb-2">
              <h3 class="small text-start fw-semibold text-body-secondary">{group.surah}:{group.ayah}</h3>
              <AyahQiraat surah={group.surah} items={group.items} range={false} />
            </section>
          }</For>
        }</Show>
      </Show>
      <PageQiraatSource page={p.page}/>
    </dialog>
  );
}

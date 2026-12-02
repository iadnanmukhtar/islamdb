import { DialogHeading } from "../../shared/dialog-heading";
import {
  Show,
  Suspense,
  onMount,
  createResource,
  createSignal,
} from "solid-js";
import { json } from "../../shared/data";

export function ReminderNote(p: {
  id: number;
  reference: string;
  source?: {key: string; url: string};
  close: () => void;
}) {
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  const [note] = createResource(
    () => p.id,
    async (id) => {
      try {
        return {
          value: (await json("/study/notes?source=" + (p.source?.key || "item:" + id))).note || {
            source_key: p.source?.key || "item:" + id,
            source_title: p.reference,
            source_url: p.source?.url || "/" + p.reference,
            version: 0,
          },
        };
      } catch {
        return { error: "The note could not load." };
      }
    },
  );
  const [draft, setDraft] = createSignal<string>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  async function save() {
    if (!note()?.value || busy()) return;
    setBusy(true);
    try {
      await json("/study/notes", "PUT", {
        ...note()!.value,
        markdown: draft(),
      });
      dialog.close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      class="ui-dialog"
      aria-label="Personal note"
      onClose={p.close}
    >
      <DialogHeading onClose={() => dialog.close()}>Personal note</DialogHeading>
      <p>{p.reference}</p>
      <Suspense fallback={<p role="status">Loading note…</p>}>
        <Show when={note()?.value}>
          <textarea
            class="form-control"
            aria-label="Note"
            value={draft() ?? note()?.value.markdown ?? ""}
            onInput={(e) => setDraft(e.currentTarget.value)}
          />
          <button
            class="btn btn-primary mt-2"
            disabled={busy() || draft() === undefined}
            onClick={save}
          >
            Save
          </button>
        </Show>
        <Show when={error() || note()?.error}>
          <p role="alert">{error() || note()?.error}</p>
        </Show>
      </Suspense>
    </dialog>
  );
}

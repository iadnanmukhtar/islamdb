import { createSignal, For, onMount, Show } from "solid-js";
import { normalizeSearch } from "../../../../shared/notebook-tags";
import { DialogHeading } from "../../shared/dialog-heading";

export function NoteTagRenameDialog(p: {
  tags: {tag: string; count: number}[]; initial: string;
  rename: (tag: string, name: string) => Promise<void>; close: () => void;
}) {
  let dialog!: HTMLDialogElement;
  const [source,setSource] = createSignal(p.initial);
  const [name,setName] = createSignal("");
  const [error,setError] = createSignal("");
  const [busy,setBusy] = createSignal(false);
  const target = () => name().trim().replace(/^#/,"");
  const count = () => p.tags.find(t => t.tag === source())?.count || 0;
  const merges = () => p.tags.some(t => t.tag !== source() && normalizeSearch(t.tag) === normalizeSearch(target()));
  onMount(() => dialog.showModal());
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy()) return;
    setError(""); setBusy(true);
    try { await p.rename(source(),target()); dialog.close(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} class="ui-dialog notebook-rename-tag" aria-label="Rename tag"
    onCancel={e => { e.stopPropagation(); if (busy()) e.preventDefault(); }} onClose={p.close}>
    <DialogHeading closeLabel="Close rename tag" onClose={() => { if (!busy()) dialog.close(); }}>Rename tag</DialogHeading>
    <form onSubmit={submit}>
      <label>Existing tag<select class="form-select" value={source()} disabled={busy()} onChange={e => {setSource(e.currentTarget.value); setError("");}}>
        <For each={p.tags}>{t => <option value={t.tag}>{t.tag}</option>}</For>
      </select></label>
      <label>New tag name<input class="form-control" autofocus required maxlength="201" disabled={busy()} value={name()} onInput={e => {setName(e.currentTarget.value); setError("");}} /></label>
      <p>{merges() ? "Merge into the existing tag" : "Rename this tag"} across {count()} {count() === 1 ? "note" : "notes"}, including inline hashtags.</p>
      <Show when={error()}><p role="alert">{error()}</p></Show>
      <footer><button type="button" class="ux-secondary-action" disabled={busy()} onClick={() => dialog.close()}>Cancel</button>
        <button class="ux-primary-action" disabled={busy() || !count() || !target() || target() === source()}>{busy() ? "Saving…" : "Rename tag"}</button></footer>
    </form>
  </dialog>;
}

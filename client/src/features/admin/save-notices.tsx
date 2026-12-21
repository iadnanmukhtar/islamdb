import { createEffect, createSignal, For, onCleanup } from "solid-js";
import { json } from "../../shared/data";
import "./save-notices.css";

type Subject = { label: string; record: string };
type Notice = { id: number; label: string; message: string; error: boolean; passageCheck?: string };
const [notices, setNotices] = createSignal<Notice[]>([]);
let sequence = 0;

export function editNotice(subject: Subject, message: string, error = false, detail = message, passageCheck?: string) {
  const entry = { id: ++sequence, label: subject.label.replace(/^Edit /i, ""), message, error, passageCheck };
  console[error ? "error" : "info"]("[Admin edit]", subject.label, subject.record, detail);
  setNotices(previous => [entry, ...previous]);
}

export function savedNotice(subject: Subject, result: { refreshPending?: boolean; warning?: boolean; message?: string; passageCheck?: string }) {
  if (result.passageCheck) {
    const message = result.message || "Passages saved. Verifying the search index.";
    editNotice(subject, message, !!result.warning, message, result.passageCheck);
    return;
  }
  const message = result.warning ? "Saved. Refresh pending." : "Saved";
  editNotice(subject, message, !!result.warning, result.message ||
    (result.refreshPending ? "Saved. Reindex queued." : message));
}

// The worker removes the durable job only after comparing Meilisearch's
// readback with the saved outline. Dismissing the notice stops polling only.
async function watchPassageCheck(entry: Notice, id: string) {
  for (const delay of [1000, 2000, 3000, 5000, 10000, 15000, 20000]) {
    await new Promise(resolve => setTimeout(resolve, delay));
    if (!notices().includes(entry)) return;
    const status = await json("/admin/content/passage-checks/" + id).catch(() => null);
    if (status?.pending === false) {
      finish("Passages and search index verified.", false);
      return;
    }
  }
  finish("Saved. Search index verification is still pending.", true);

  function finish(message: string, error: boolean) {
    setNotices(items => items.map(item => item === entry ? { ...entry, passageCheck: undefined, message, error } : item));
  }
}

function Toast(props: { entry: Notice }) {
  const dismiss = () => setNotices(items => items.filter(item => item.id !== props.entry.id));
  if (props.entry.passageCheck) void watchPassageCheck(props.entry, props.entry.passageCheck);
  else {
    const timer = setTimeout(dismiss, props.entry.error ? 12000 : 6000);
    onCleanup(() => clearTimeout(timer));
  }
  return <div class="admin-save-toast" classList={{"admin-save-error": props.entry.error}}>
    <i class={'bi bi-' + (props.entry.error ? 'info-circle' : props.entry.passageCheck ? 'clock' : 'check')} aria-hidden="true" />
    <span role={props.entry.error ? "alert" : "status"}>{props.entry.error ? props.entry.label + " · " + props.entry.message : props.entry.message + " · " + props.entry.label}</span>
    <button type="button" class="content-editor-trigger" aria-label="Dismiss notification" onClick={dismiss}><i class="bi bi-x-lg" aria-hidden="true" /></button>
  </div>;
}

export function AdminSaveNotices() {
  let stack!: HTMLDivElement;
  createEffect(() => {
    if (notices().length) stack.showPopover();
    else stack.hidePopover();
  });
  return <div ref={stack} popover="manual" class="admin-save-stack" dir="ltr" lang="en">
    <For each={notices()}>{entry => <Toast entry={entry}/>}</For>
  </div>;
}

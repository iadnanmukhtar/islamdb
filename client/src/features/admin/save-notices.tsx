import { createEffect, createSignal, For, onCleanup } from "solid-js";
import "./save-notices.css";

type Subject = { label: string; record: string };
type Notice = { id: number; label: string; message: string; error: boolean };
const [notices, setNotices] = createSignal<Notice[]>([]);
let sequence = 0;

export function editNotice(subject: Subject, message: string, error = false, detail = message) {
  const entry = { id: ++sequence, label: subject.label.replace(/^Edit /i, ""), message, error };
  console[error ? "error" : "info"]("[Admin edit]", subject.label, subject.record, detail);
  setNotices(previous => [entry, ...previous]);
}

export function savedNotice(subject: Subject, result: { refreshPending?: boolean; warning?: boolean; message?: string }) {
  const message = result.warning ? "Saved. Refresh pending." : "Saved";
  editNotice(subject, message, !!result.warning, result.message ||
    (result.refreshPending ? "Saved. Reindex queued." : message));
}

function Toast(props: { entry: Notice }) {
  const dismiss = () => setNotices(items => items.filter(item => item.id !== props.entry.id));
  const timer = setTimeout(dismiss, props.entry.error ? 12000 : 6000);
  onCleanup(() => clearTimeout(timer));
  return <div class="admin-save-toast" classList={{"admin-save-error": props.entry.error}}>
    <i class={'bi bi-' + (props.entry.error ? 'info-circle' : 'check')} aria-hidden="true" />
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

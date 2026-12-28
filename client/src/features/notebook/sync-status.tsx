import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";

export type SyncState = "saving" | "device" | "drive" | "synced" | "offline" | "cached" |
  "unverified" | "sending" | "connect" | "retry" | "pending" | "blocked" | "empty" | "unsaved";

function saveTime(value?: string) {
  if (!value) return;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return;
  const today = new Date().toDateString() === date.toDateString();
  return {iso:date.toISOString(), title:date.toLocaleString(), label:date.toLocaleString(undefined,
    {dateStyle:today ? undefined : "short", timeStyle:"short"})};
}

export function SyncStatus(p: {
  state: SyncState; deadline?: number; error?: string; updated?: string;
  sync: () => Promise<void>; connect: () => void;
}) {
  const [seconds, setSeconds] = createSignal(0);
  createEffect(() => {
    const deadline = p.deadline;
    if (p.state !== "retry" || !deadline) return setSeconds(0);
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    onCleanup(() => clearInterval(timer));
  });
  const confirmed = () => p.state === "drive" || p.state === "synced";
  const timestamp = createMemo(() => confirmed() || p.state === "cached" || p.state === "unverified"
    ? saveTime(p.updated) : undefined);
  const message = () => {
    switch (p.state) {
      case "drive": return "Synced to Google Drive.";
      case "synced": return "Synced to your notebook.";
      case "saving": return "Saving on this device…";
      case "unsaved": return "Unsaved changes. Keep this note open and try saving again.";
      case "cached": return "Offline. Showing the last synced copy.";
      case "unverified": return "Showing a saved copy. Couldn’t check for newer edits.";
      case "offline": return "Sync will resume when you’re online.";
      case "connect": return "Connect Google Drive to sync.";
      case "sending": return "Syncing…";
      case "retry": return seconds() ? "Retrying sync in " + seconds() + "s." : "Retrying sync…";
      case "blocked": return p.error || "Sync needs attention.";
      case "device": return "";
      case "empty": return "Add a title or text to sync.";
      case "pending": return "Sync pending.";
    }
  };
  const local = () => ["offline","connect","pending","retry","sending","blocked","device","empty"].includes(p.state);
  return <div class="notebook-save-status notebook-sync-status" data-confirmed={confirmed() ? "" : undefined}
    data-busy={["saving","retry","sending","pending"].includes(p.state) ? p.state : undefined}>
    <span role="status">
      <Show when={local()}><span>Saved on this device.</span>{" "}</Show>
      <span aria-live={p.state === "retry" ? "off" : undefined}>{message()}</span>
    </span>
    <Show when={timestamp()}>{time =>
      <time dateTime={time().iso} title={time().title} aria-label={"Last synced " + time().title}>{time().label}</time>
    }</Show>
    <Show when={["retry","pending","blocked","unverified"].includes(p.state)}>
      <button type="button" onClick={() => void p.sync()}>Sync now</button>
    </Show>
    <Show when={p.state === "connect"}><button type="button" onClick={p.connect}>Connect</button></Show>
  </div>;
}

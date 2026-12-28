import { createEffect, createSignal, onCleanup, onMount } from "solid-js";

// Both a mounted editor and a reader without an open note can resume uploads.
export function onSyncOpportunity(sync: (reconnected: boolean) => void) {
  const reconnect = () => sync(true);
  const resume = () => {
    if (document.visibilityState === "visible") sync(false);
  };
  window.addEventListener("online", reconnect);
  document.addEventListener("notebookDriveConnected", reconnect);
  window.addEventListener("focus", resume);
  document.addEventListener("visibilitychange", resume);
  onCleanup(() => {
    window.removeEventListener("online", reconnect);
    document.removeEventListener("notebookDriveConnected", reconnect);
    window.removeEventListener("focus", resume);
    document.removeEventListener("visibilitychange", resume);
  });
}

// These failures describe a single attempt. A proxy or a busy Drive operation
// can reject a write while other notebook requests still succeed.
export function retryableSyncError(error: unknown) {
  if (error instanceof TypeError) return true;
  if (!error || typeof error !== "object") return false;
  const status = "status" in error ? Number(error.status) : 0;
  return status === 408 || status === 429 || (status >= 500 && status < 600) ||
    ("busy" in error && error.busy === true);
}

// The UI reads the deadline of the actual scheduled pass, including backoff.
// Returning online triggers an immediate pass via onSyncOpportunity.
export function createSyncSchedule(pending: () => boolean, retry: () => Promise<void>) {
  const [online, setOnline] = createSignal(true);
  const [deadline, setDeadline] = createSignal<number>();
  onMount(() => {
    const connectionChanged = () => setOnline(navigator.onLine);
    connectionChanged();
    window.addEventListener("online", connectionChanged);
    window.addEventListener("offline", connectionChanged);
    onCleanup(() => {
      window.removeEventListener("online", connectionChanged);
      window.removeEventListener("offline", connectionChanged);
    });
  });
  createEffect(() => {
    if (!pending() || !online()) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    function schedule(delay: number) {
      setDeadline(Date.now() + delay);
      timer = setTimeout(async () => {
        setDeadline(undefined);
        await retry();
        if (!stopped) schedule(Math.min(delay * 2, 120000));
      }, delay);
    }
    schedule(5000);
    onCleanup(() => {
      stopped = true;
      clearTimeout(timer);
      setDeadline(undefined);
    });
  });
  return {online, deadline};
}

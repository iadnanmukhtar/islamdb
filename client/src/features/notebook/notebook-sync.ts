import { onCleanup } from "solid-js";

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

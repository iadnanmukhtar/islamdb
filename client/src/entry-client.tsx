import "bootstrap/dist/js/bootstrap.bundle.min.js";
import { mount, StartClient } from "@solidjs/start/client";
if (
  document.getElementById("offline-entry") &&
  location.pathname !== "/offline"
) {
  (window as any).__offlineRoute =
    location.pathname + location.search + location.hash;
  history.replaceState(null, "", "/offline");
}
mount(() => <StartClient />, document.getElementById("app")!);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});

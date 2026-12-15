// Keep the dock and overlays available by requesting fullscreen on the root.
// The reader's own viewport layout also works when the browser declines.
export function enterReaderFullscreen(onExit: () => void, onReady?: () => void): () => void {
  const root = document.documentElement;
  let disposed = false, owned = false;

  function changed() {
    if (owned && !document.fullscreenElement) {
      owned = false;
      onExit();
    }
  }
  function dispose() {
    disposed = true;
    document.removeEventListener("fullscreenchange", changed);
    if (owned && document.fullscreenElement === root)
      void document.exitFullscreen().catch(() => {});
    owned = false;
  }
  async function request() {
    if (document.fullscreenElement || !root.requestFullscreen) return;
    try {
      await root.requestFullscreen();
      owned = true;
    } catch { /* Use the viewport fallback. */ }
  }
  // Start synchronously while the opening click still has user activation.
  void request().then(() => {
    if (disposed) return dispose(); // A late grant still needs to be released.
    if (owned) document.addEventListener("fullscreenchange", changed);
    onReady?.();
  });
  return dispose;
}

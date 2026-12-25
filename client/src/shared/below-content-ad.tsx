import { createContext, onCleanup, Show, useContext } from "solid-js";
import { Portal } from "solid-js/web";

export const adSensePublisher = "ca-pub-1199080602686133";

export const AdsSuppressed = createContext<() => boolean>(() => false);
export const notebookPath = /^\/(?:quran\/)?notebook\/?$/;

export function BelowContentAd() {
  const suppressed = useContext(AdsSuppressed);
  function observeUnit(unit: HTMLModElement) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (!unit.isConnected) return;
      const ads = window as Window & { adsbygoogle?: { push(request: object): unknown } };
      ads.adsbygoogle ??= [];
      ads.adsbygoogle.push({});
    }, { rootMargin: "200px" });
    observer.observe(unit);
    onCleanup(() => observer.disconnect());
  }
  return <Show when={!suppressed()}><Portal mount={document.getElementById("below-content-ad")!}>
    <aside class="container d-print-none" aria-label="Advertisement">
      <ins ref={observeUnit} class="adsbygoogle" style={{ display: "block" }} data-ad-client={adSensePublisher}
        data-ad-slot="6862800431" data-ad-format="auto" data-full-width-responsive="true" />
    </aside>
  </Portal></Show>;
}

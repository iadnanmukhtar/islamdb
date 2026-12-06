import { onCleanup } from "solid-js";
import { Portal } from "solid-js/web";

export const adSensePublisher = "ca-pub-1199080602686133";

export function BelowContentAd() {
  function observeUnit(unit: HTMLModElement) {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (!unit.isConnected) return;
      if (!document.getElementById("adsense-library")) {
        const script = document.createElement("script");
        script.id = "adsense-library";
        script.async = true;
        script.crossOrigin = "anonymous";
        script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + adSensePublisher;
        document.head.append(script);
      }
      const ads = window as Window & { adsbygoogle?: { push(request: object): unknown } };
      ads.adsbygoogle ??= [];
      ads.adsbygoogle.push({});
    }, { rootMargin: "200px" });
    observer.observe(unit);
    onCleanup(() => observer.disconnect());
  }
  return <Portal mount={document.getElementById("below-content-ad")!}>
    <aside class="container d-print-none" aria-label="Advertisement">
      <ins ref={observeUnit} class="adsbygoogle" style={{ display: "block" }} data-ad-client={adSensePublisher}
        data-ad-slot="6862800431" data-ad-format="auto" data-full-width-responsive="true" />
    </aside>
  </Portal>;
}

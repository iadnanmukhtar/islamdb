import { useBeforeLeave } from "@solidjs/router";
import { onMount } from "solid-js";
import { isQuranPath } from "./site-brand";

export function useGoogleAnalytics() {
  function tagFor(url: URL) {
    const { siteAnalytics, quranAnalytics } = document.documentElement.dataset;
    const tag = url.hostname.startsWith("quran.") || isQuranPath(url.pathname)
      ? quranAnalytics : siteAnalytics;
    return tag && /^G-[A-Z0-9]+$/.test(tag) ? tag : undefined;
  }

  // Each document owns one stream. GA measures same-stream router history changes.
  useBeforeLeave(event => {
    if (typeof event.to !== "string" || event.defaultPrevented) return;
    const current = new URL(location.href);
    const next = new URL(event.to, current);
    if (tagFor(next) === tagFor(current)) return;
    event.preventDefault();
    if (event.options?.replace) location.replace(next.href);
    else location.assign(next.href);
  });

  onMount(() => {
    const tag = tagFor(new URL(location.href));
    if (!tag) return;
    const analytics = window as Window & {
      dataLayer?: IArguments[];
      gtag?: (...args: unknown[]) => void;
    };
    analytics.dataLayer ??= [];
    analytics.gtag ??= function () { analytics.dataLayer!.push(arguments); };
    analytics.gtag("js", new Date());
    analytics.gtag("config", tag);
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + tag;
    document.head.append(script);
  });
}

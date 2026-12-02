import type { JSX } from "solid-js";

export function QuranNavigationTrigger(p: {
  tab?: "surah" | "juz" | "page";
  page?: number;
  surah?: number | string;
  juz?: number;
  label?: string;
  class?: string;
  children: JSX.Element;
}) {
  return <button type="button" class={p.class} aria-label={p.label} aria-controls="quran-navigation-rail"
    data-bs-toggle="offcanvas" data-bs-target="#quran-navigation-rail" data-navigation-open-tab={p.tab}
    data-navigation-page={p.page} data-navigation-surah={p.surah} data-navigation-juz={p.juz}>
    {p.children}
  </button>;
}

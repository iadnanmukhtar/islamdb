import { For } from "solid-js";

export const crumbSeparator = " ‹ ";

// Reader data stays in outline order. Only the displayed trail is leaf first.
export function leafFirst<T>(path?: readonly T[]): T[] {
  return path ? [...path].reverse() : [];
}

type Link = { href: string; label: string; title?: string };
type Language = "en" | "ar";

export function ReadingBreadcrumbs(p: { links: (lang: Language) => Link[] }) {
  return <nav class="passage-context chapter-breadcrumbs" aria-label="Reading location">
    <For each={["en", "ar"] as const}>{lang =>
      <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
        <For each={leafFirst(p.links(lang))}>{(link, i) => <>
          {i() > 0 && crumbSeparator}<a href={link.href} title={link.title}>{link.label}</a>
        </>}</For>
      </div>
    }</For>
  </nav>;
}

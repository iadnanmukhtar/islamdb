import { crumbSeparator, leafFirst } from "../reader/breadcrumbs";
import { For, Show } from "solid-js";
import type { Row } from "../../shared/data";
import { chapterNumber, numberedHeading } from "../reader/book-heading-number";
import "./canonical-location.css";

export const topicHref = (alias: string, id: string) => "/" + encodeURIComponent(alias) + "/canonical/" + encodeURIComponent(id);

type LocationProps = { book: Row; arabic: boolean };

function BookContentsLink(p: LocationProps & { canonical?: boolean }) {
  const name = () => p.arabic ? p.book.name || p.book.shortName : p.book.name_en || p.book.shortName_en;
  return <a href={"/" + encodeURIComponent(p.book.alias) + (p.canonical ? "?view=canonical" : "")}>
    {p.canonical && p.book.alias !== "index" && (p.arabic ? "الفهرس الموحّد لِ" : "Canonical ")}{name() || p.book.alias}
  </a>;
}

export function sourceHeadingTitle(h: Row, arabic: boolean) {
  const title = h[arabic ? "title" : "title_en"]?.trim();
  return title && title.toLowerCase() !== "null" ? title : numberedHeading(h, arabic);
}

export function SourceLocation(p: LocationProps & { headings: Row[]; class?: string; shorten?: boolean; showBook?: boolean }) {
  return <div class={"hadith-source-location " + (p.class || "")} dir={p.arabic ? "rtl" : "ltr"}>
    <Show when={p.headings.length}>§{" "}</Show>
    <For each={p.headings}>{(h, index) => {
      const title = () => sourceHeadingTitle(h, p.arabic);
      return <>{index() > 0 && crumbSeparator}<a href={h.href || "/" + p.book.alias + "/" + chapterNumber(h).join("/")} title={title()}>
        {p.shorten && title().length > 30 ? title().slice(0, 29).replace(/\s+\S*$/, "") + "..." : title()}
      </a></>;
    }}</For>
    <Show when={p.showBook !== false}>{p.headings.length > 0 && crumbSeparator}<BookContentsLink {...p} /></Show>
  </div>;
}

export function CanonicalLocation(p: LocationProps & { path?: Row[] }) {
  return <Show when={p.path?.length}>
    <div class="hadith-canonical-location" lang={p.arabic ? "ar" : "en"} dir={p.arabic ? "rtl" : "ltr"}>
      §{" "}<For each={leafFirst(p.path)}>{(topic, index) => <>
        {index() > 0 && crumbSeparator}<a href={topicHref(p.book.alias, topic.id)}>{p.arabic ? topic.title : topic.title_en}</a>
      </>}</For>
      {crumbSeparator}<BookContentsLink {...p} canonical />
    </div>
  </Show>;
}

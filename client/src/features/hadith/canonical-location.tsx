import { canonicalHadithEnabled } from "../../shared/canonical-hadith";
import { For, Show } from "solid-js";
import type { Row } from "../../shared/data";
import { chapterNumber } from "../reader/book-heading-number";
import "./canonical-location.css";

export const topicHref = (alias: string, id: string) => "/" + encodeURIComponent(alias) + "/canonical/" + encodeURIComponent(id);

type LocationProps = { book: Row; arabic: boolean };

function BookContentsLink(p: LocationProps & { canonical?: boolean }) {
  const name = () => p.arabic ? p.book.name || p.book.shortName : p.book.name_en || p.book.shortName_en;
  return <a href={"/" + encodeURIComponent(p.book.alias) + (p.canonical ? "?view=canonical" : "")}>
    {p.canonical && p.book.alias !== "index" && (p.arabic ? "الفهرس الموحّد لِ" : "Canonical ")}{name() || p.book.alias}
  </a>;
}

export function SourceLocation(p: LocationProps & { headings: Row[]; class?: string; shorten?: boolean; showBook?: boolean }) {
  const connector = () => p.arabic ? " في " : " in ";
  return <div class={"hadith-source-location " + (p.class || "")}>
    <Show when={p.headings.length}>§{" "}</Show>
    <For each={p.headings}>{(h, index) => {
      const title = () => h[p.arabic ? "title" : "title_en"] || (h.level === 1 ? "Chapter" : "Section");
      return <>{index() > 0 && connector()}<a href={h.href || "/" + p.book.alias + "/" + chapterNumber(h).join("/")} title={title()}>
        {p.shorten && title().length > 30 ? title().slice(0, 29).replace(/\s+\S*$/, "") + "..." : title()}
      </a></>;
    }}</For>
    <Show when={p.showBook !== false}>{p.headings.length > 0 && connector()}<BookContentsLink {...p} /></Show>
  </div>;
}

export function CanonicalLocation(p: LocationProps & { path?: Row[] }) {
  return <Show when={canonicalHadithEnabled() && p.path?.length}>
    <div class="hadith-canonical-location" lang={p.arabic ? "ar" : "en"} dir={p.arabic ? "rtl" : "ltr"}>
      §{" "}<For each={p.path}>{(topic, index) => <>
        {index() > 0 && " › "}<a href={topicHref(p.book.alias, topic.id)}>{p.arabic ? topic.title : topic.title_en}</a>
      </>}</For>
      {p.arabic ? " في " : " in "}<BookContentsLink {...p} canonical />
    </div>
  </Show>;
}

import { For, Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { ContentEditor } from "../admin/content-editor";
import type { ColumnLanguage } from "../hadith/language-columns";
import { formatHeadingNumber } from "./book-heading-number";
import { BookOutlineRow, BookOutlineTitles, normalizeContentFilter } from "./book-outline-row";

export const articleHref = (base: string, row: Row) =>
  base + "/introduction/" + formatHeadingNumber(row.h2);

export function matchingArticles(rows: Row[] = [], query: string) {
  if (!query || normalizeContentFilter("Ci Introduction المقدمة").includes(query)) return rows;
  return rows.filter(r => normalizeContentFilter([formatHeadingNumber(r.h2), r.title_en, r.title].join(" ")).includes(query));
}

export function IntroductionLink(p: { base: string; items: Row[]; active?: string }) {
  return <Show when={p.items.length}>
    <a href={p.base + "/introduction"} aria-current={p.active === "introduction" ? "location" : undefined}>Introduction</a>
  </Show>;
}

type ArticleRows = { base: string; items: Row[]; only?: ColumnLanguage; compact?: boolean };

export function IntroductionArticleRows(p: ArticleRows & { trackArticles?: boolean; englishPrefix?: (article: Row) => JSX.Element }) {
  return <For each={p.items}>{r =>
    <BookOutlineRow heading={{level: 2}} chapterId={p.trackArticles ? Number(r.h2) : undefined} compact={p.compact} code={formatHeadingNumber(r.h2)}>
      <BookOutlineTitles english={r.title_en || (!r.title ? "Introduction" : "")} arabic={r.title}
        englishPrefix={p.englishPrefix?.(r)} id={r.id} href={articleHref(p.base, r)} only={p.only}
        tools={() => <ContentEditor kind="heading" id={r.id} label="introduction"/>} />
    </BookOutlineRow>
  }</For>;
}

export function IntroductionOutline(p: ArticleRows & {
  open: boolean;
  toggle: () => void;
}) {
  return <Show when={p.items.length}>
    <BookOutlineRow heading={{level: 1}} chapterId="introduction" compact={p.compact} code="Ci"
      disclosureLabel="Introduction" open={p.open} toggle={p.toggle}>
      <BookOutlineTitles english="Introduction" arabic="المقدمة" href={p.base + "/introduction"} only={p.only} />
    </BookOutlineRow>
    <Show when={p.open}><IntroductionArticleRows base={p.base} items={p.items} compact={p.compact} only={p.only} /></Show>
  </Show>;
}

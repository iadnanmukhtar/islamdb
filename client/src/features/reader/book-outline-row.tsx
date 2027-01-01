import { Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { CountPill } from "../../shared/count-pill";
import { Icon } from "../../shared/icon";
import { InlineText } from "../admin/inline-text";
import type { ColumnLanguage } from "../hadith/language-columns";
import { headingNumber } from "./book-heading-number";

// Some books also have a readable chapter zero.
export type OutlineKey = number | "introduction";

export function normalizeContentFilter(value: string) {
  return (value || '')
    .toString()
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu, '')
    .replace(/\p{M}/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ى/gu, 'ي')
    .replace(/[ʿʾʻʼ'’`]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const outlineCode = (heading: Row) =>
  (heading.level === 1 ? "C" : "S") + headingNumber(heading);

export function BookOutlineTitles(p: {
  english?: string;
  arabic?: string;
  id?: unknown;
  href?: string;
  only?: ColumnLanguage;
  count?: number;
  fullTitle?: boolean;
  englishPrefix?: JSX.Element;
  tools?: () => JSX.Element;
}) {
  // A row with only one translation stays readable in every column view.
  const both = () => !!(p.english && p.arabic) && !p.only;
  const title = (value: string, field: "title_en" | "title", max: number) => {
    const text = !p.fullTitle && value.length > max ? value.slice(0, max) + "…" : value;
    // Edit mode can turn on after hydration. Each branch needs its own node
    // so the editor never moves the link before Solid replaces it.
    const renderTitle = () => p.href ? <a href={p.href} title={value}>{text}</a> : <span title={value}>{text}</span>;
    return p.id == null ? renderTitle() : <InlineText kind="heading" id={p.id} field={field}>{renderTitle()}</InlineText>;
  };
  const suffix = () => <>
    <Show when={p.count != null}>
      {"\u00a0"}<CountPill variant="soft" label={p.count === 1 ? "1 entry" : p.count + " entries"}>{p.count}</CountPill>
    </Show>
    {p.tools?.()}
  </>;
  return <>
    <Show when={p.english && (!p.arabic || p.only !== "ar")}>
      <td class="toc-outline-cell" lang="en" colSpan={both() ? 1 : 2}>{p.englishPrefix}{title(p.english!, "title_en", 75)}{suffix()}</td>
    </Show>
    <Show when={p.arabic && (!p.english || p.only !== "en")}>
      <td lang="ar" dir="rtl" colSpan={both() ? 1 : 2}>{title(p.arabic!, "title", 150)}{(!p.english || p.only === "ar") && suffix()}</td>
    </Show>
  </>;
}

export function BookOutlineRow(p: {
  heading: Row;
  chapterId?: OutlineKey;
  id?: string;
  code?: string;
  compact?: boolean;
  disclosureLabel?: string;
  reserveDisclosure?: boolean;
  open?: boolean;
  toggle?: () => void;
  children: JSX.Element;
}) {
  return <tr id={p.id} data-chapter={p.chapterId} data-level={p.heading.level}
    classList={{chapter: p.heading.level === 1, "toc-section-row": p.heading.level !== 1, "toc-subsection-row": Number(p.heading.level) >= 3}}>
    <Show when={!p.compact}><td class="hadith-start-number">{p.heading.start}</td></Show>
    <td class="book-outline-number toc-outline-cell">
      <Show when={p.disclosureLabel} fallback={p.reserveDisclosure && <i class="toc-expand-spacer" aria-hidden="true" />}>
        <button type="button" class="toc-expand-btn" aria-expanded={p.open}
          aria-label={(p.open ? "Hide" : "Show") + " sections for " + p.disclosureLabel}
          onClick={p.toggle}><Icon name={p.open ? "chevron-down" : "chevron-right"} /></button>
      </Show>
      {p.code ?? outlineCode(p.heading)}
    </td>
    {p.children}
  </tr>;
}

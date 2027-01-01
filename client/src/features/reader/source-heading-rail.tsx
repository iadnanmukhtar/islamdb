import { BookHeadingRail } from "./book-heading-rail";
import { For, Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { formatHeadingNumber, headingNumber } from "./book-heading-number";
const label = (h: Row) => h.level === 1 ? "Chapter" : h.level >= 3 ? "Subsection" : "Section";

export function SourceHeadingRail(p: {book: Row;label?:string;bookHref?:string; bookLinks?: JSX.Element; chapter?: Row;heading: Row;items: Row[];activeId: number;href:(h:Row)=>string;previous?: Row;next?: Row;flat?: boolean;inPage?:boolean}) {
  return <BookHeadingRail class="col-lg-3 chapter-rail" label={p.label || "Chapter headings"} listClass="book-heading-list ux-menu-list chapter-rail-list" header={<>
          <a class={p.flat ? "book-heading-group" : "book-heading-kicker"} href={p.bookHref || "/" + p.book.alias}>
            {p.book.shortName_en}
          </a>
          {p.bookLinks}
          <Show when={!p.flat}>
            <Show when={p.previous}>
              {(h) => (
                <a rel="prev" href={h().path}>
                  {formatHeadingNumber(h().h1)} {h().title_en || h().title}
                </a>
              )}
            </Show>
            <strong class="book-heading-group" aria-current={p.chapter?.locationKey && Number(p.chapter.id) === p.activeId ? "location" : undefined}>
              <Show when={p.heading.h1 != null}>{formatHeadingNumber(p.heading.h1)} </Show>
              {p.chapter?.title_en || p.chapter?.title}
            </strong>
          </Show>
    </>}>
          <For each={p.items}>
            {(h) => (
              <a
                classList={{
                  "chapter-rail-subheading": h.level >= 3,
                  "chapter-rail-parent": h.level === 2 && Number(h.h2) === Number(p.heading.h2),
                }}
                aria-current={
                  Number(h.id) === p.activeId ? "location" : undefined
                }
                dir={!h.title_en && h.title ? "rtl" : undefined}
                lang={!h.title_en && h.title ? "ar" : undefined}
                href={p.href(h)}
                onClick={(e) => {
                  if (!p.inPage || h.level < 3) return;
                  const target = document.getElementById("heading-" + h.id);
                  if (target) {
                    e.preventDefault();
                    target.scrollIntoView({ behavior: "instant" });
                  }
                }}
              >
                {h.locationKey ? (h.level === 4 ? "↳ " : h.code + " ") : h.level === 4 ? headingNumber(h) + " " : h.level !== 3 ? formatHeadingNumber(h.level === 1 ? h.h1 : h.h2) + " " : ""}
                {h.title_en || h.title || label(h)}
              </a>
            )}
          </For>
          <Show when={!p.flat && p.next}>
            {(h) => (
              <a rel="next" href={h().path}>
                <Show when={h().h1 != null && !h().invocation}>{formatHeadingNumber(h().h1)} </Show>{h().title_en || h().title}
              </a>
            )}
          </Show>
  </BookHeadingRail>;
}

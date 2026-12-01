import { BookBookmark } from "../account/location-bookmark";
import { useLocation } from "@solidjs/router";
import "./book-details.css";

import { Show, createEffect, createSignal, on, onMount } from "solid-js";
import type { Row } from "../../shared/data";
import { html, Markdown } from "../../shared/text";
import { Icon } from "../../shell/unlocked-shell";

export function BookDetails(p: {
  book: Row;
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  start?: string;
  startLabel?: string;
}) {
  const location = useLocation();
  let disclosure!: HTMLDetailsElement;
  const [hydrated, setHydrated] = createSignal(false);
  onMount(() => {
    // A reader may already have opened the server-rendered disclosure.
    if (disclosure.open) p.onExpandedChange(true);
    else disclosure.open = p.expanded;
    setHydrated(true);
  });
  createEffect(
    on(
      () => p.expanded,
      (expanded) => {
        disclosure.open = expanded;
      },
      { defer: true },
    ),
  );
  const book = p.book;
  const death = String(book.death || "").trim();
  const era = /\b(?:AH|H)\b|هـ/i.test(death) ? death : death + " AH";
  const englishDeath = /^d\./i.test(era) ? era : "d. " + era;
  const arabicDeath = death
    .replace(/^d\.\s*/i, "")
    .replace(/\b(?:AH|H)\b|هـ/gi, "")
    .trim();
  const author = book.author_en || book.author;
  const publication = [
    book.published_year && "Pub. " + book.published_year,
    book.publisher,
  ]
    .filter(Boolean)
    .join(", ");
  const showCount =
    book.total != null &&
    book.total !== "" &&
    Number.isSafeInteger(Number(book.total)) &&
    Number(book.total) >= 0;
  const count = showCount ? Number(book.total).toLocaleString("en-US") : "";
  return (
    <section class="toc-details" aria-labelledby="toc-details-toggle">
      <details
        class="toc-details-toolbar"
        ref={disclosure}
        onToggle={(event) => p.onExpandedChange(event.currentTarget.open)}
      >
        <summary
          id="toc-details-toggle"
          role="button"
          class="ux-text-action"
          aria-controls="book-details"
          aria-expanded={hydrated() ? p.expanded : undefined}
        >
          <Icon name="info-circle" />
          <span>Book details</span>
          <Icon name="chevron-down" />
        </summary>
        <div id="book-details" class="toc-details-body">
          <Show
            when={
              book.title_en ||
              book.title ||
              author ||
              death ||
              publication ||
              book.aqidah ||
              showCount
            }
          >
            <div
              class="tafsir-book-meta book-metadata"
              classList={{
                "book-metadata-single": !(
                  book.title ||
                  book.author ||
                  death ||
                  showCount
                ),
              }}
            >
              <Show when={book.title_en}>
                <div innerHTML={html(book.title_en)} />
              </Show>
              <Show when={book.title}>
                <div lang="ar" dir="rtl" innerHTML={html(book.title)} />
              </Show>
              <Show when={author || death}>
                <div>
                  <span innerHTML={html(author || "")} />
                  {death && ` (${englishDeath})`}
                </div>
              </Show>
              <Show when={book.author || death}>
                <div lang="ar" dir="rtl">
                  <span innerHTML={html(book.author || "")} />
                  {death && ` (ت. ${arabicDeath} هـ)`}
                </div>
              </Show>
              <Show when={publication}>
                <div>{publication}</div>
              </Show>
              <Show when={book.aqidah}>
                <div innerHTML={html(book.aqidah)} />
              </Show>
              <Show when={showCount}>
                <div class="book-metadata-count">
                  <div>{book.type === "sirah" ? "Total passages" : "Total ahadith"}: {count}</div>
                  <div lang="ar" dir="rtl">
                    {book.type === "sirah" ? "عدد المقاطع" : "عدد الأحاديث"}: {count}
                  </div>
                </div>
              </Show>
            </div>
          </Show>
          <Markdown bookDescription text={book.description} />
          <BookBookmark book={book} href={location.pathname + location.search} />
        </div>
      </details>
      <Show when={p.start}>
        {(href) => (
          <nav class="toc-actions" aria-label="Book actions">
            <a class="ux-primary-action" href={href()}>
              {p.startLabel || "Start reading"}
            </a>
          </nav>
        )}
      </Show>
    </section>
  );
}

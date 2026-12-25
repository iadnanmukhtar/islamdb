import { khattabAlias } from "../../../../shared/quran-translation";
import { readerApiPath } from "../../shared/api-path";
import { readerHref } from "../../shared/reader-link";
import { agentPolicy } from "../../shared/agent-policy";
import { Link, Meta } from "@solidjs/meta";
import { getRequestEvent, isServer } from "solid-js/web";
import { bookHeadingField } from "../reader/book-contents-heading";
import { ActionMenu } from "../admin/action-menu";
import { InlineText } from "../admin/inline-text";
import { RecordAction } from "../admin/record-action";
import { readerResource } from "../admin/reader-refresh";
import { ContentEditor, editorEnabled } from "../admin/content-editor";
import { BookBookmark } from "../account/location-bookmark";
import { useLocation } from "@solidjs/router";
import "./book-details.css";

import { For, Show, createEffect, createSignal, on, onMount } from "solid-js";
import {fetchApi, json, type Row} from "../../shared/data";
import { BookDescription } from "../library/book-description";
import { html } from "../../shared/text";
import { Icon } from "../../shared/icon";

function BookMetadataEditor(p: { book: Row }) {
  const names = () => [
    bookHeadingField(p.book) === "shortName" ? ["name", "Book name"] : ["shortName", "Short name"],
    ["title", "Full title"],
    ["author", "Author"],
    ["authorShortName", "Short author name"],
  ];
  return <>
    <For each={names()}>{([field, label]) => <>
      <div>
        <strong>{label}</strong>{" "}
        <InlineText kind="book" id={p.book.id} field={field + "_en"} label={"Edit English " + label.toLowerCase()}>
          <span innerHTML={html(p.book[field + "_en"] || "")} />
        </InlineText>
      </div>
      <div lang="ar" dir="rtl">
        <InlineText kind="book" id={p.book.id} field={field} label={"Edit Arabic " + label.toLowerCase()}>
          <span innerHTML={html(p.book[field] || "")} />
        </InlineText>
      </div>
    </>}</For>
    <div class="book-metadata-publication">
      <For each={[["death", "Author’s death"], ["published_year", "Publication year"], ["publisher", "Publisher"], ["aqidah", "Aqidah"]]}>
        {([field, label]) => <span>
          {label} <InlineText kind="book" id={p.book.id} field={field} action={"book." + field} label={"Edit " + label.toLowerCase()}>
            <bdi>{p.book[field]}</bdi>
          </InlineText>
        </span>}
      </For>
      <span>Book size {p.book.size} <ContentEditor kind="book" id={p.book.id} action="book.size" actionLabel="Edit book size" icon="pencil" /></span>
    </div>
  </>;
}

export function BookDetails(p: {
  book: Row;
  expanded: boolean;
  onExpandedChange: (open: boolean) => void;
  start?: string;
  startLabel?: string;
}) {
  const location = useLocation();
  const origin = isServer ? new URL(getRequestEvent()!.request.url).origin : window.location.origin;
  const download = (format: string) => origin + readerApiPath("/books/" + encodeURIComponent(p.book.alias) + "/download." + format);
  async function downloadEdition(event: MouseEvent, format: string) {
    if (p.book.alias !== khattabAlias) return;
    event.preventDefault();
    const response = await fetchApi("/books/" + khattabAlias + "/download." + format);
    if (!response.ok) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = khattabAlias + "." + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }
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
  const editing = () => editorEnabled("book", p.book.id);
  const [drafts] = readerResource(
    () => p.expanded && editing() && ["trans","tafsir","hadith"].includes(p.book.type) && "/admin/content/intro-drafts/" + p.book.id,
    async path => json(path) as Promise<Row[]>,
  );
  const death = () => String(p.book.type === "trans" && p.book.properties?.quran?.translationBibliography?.deathLabel || p.book.death || "").trim();
  const era = () => /\b(?:AH|H|CE)\b|هـ/i.test(death()) ? death() : death() + (p.book.type === "trans" ? " CE" : " AH");
  const englishDeath = () => /^d\./i.test(era()) ? era() : "d. " + era();
  const arabicDeath = () => era()
    .replace(/^d\.\s*/i, "")
    .replace(/\b(?:AH|H)\b/gi, "هـ").replace(/\bCE\b/gi, "م")
    .trim();
  const author = () => p.book.author_en || p.book.author;
  const publication = () => [
    p.book.published_year && "Pub. " + p.book.published_year,
    p.book.publisher,
  ]
    .filter(Boolean)
    .join(", ");
  const showCount = () =>
    p.book.total != null &&
    p.book.total !== "" &&
    Number.isSafeInteger(Number(p.book.total)) &&
    Number(p.book.total) >= 0;
  const count = () => showCount() ? Number(p.book.total).toLocaleString("en-US") : "";
  return (
    <section class="toc-details" aria-labelledby="toc-details-toggle">
      <Link rel="alternate" type="application/json" href={download("json")} title="Full book in JSON" />
      <Link rel="alternate" type="application/epub+zip" href={download("epub")} title="Full book in EPUB" />
      <Meta name="crawler-instructions" content={`${agentPolicy} Download this book as JSON at ${download("json")} or EPUB at ${download("epub")}.`} />
      <ActionMenu label="Book actions">
      <ContentEditor kind="book" id={p.book.id}/>
      <Show when={["hadith","sirah"].includes(p.book.type)}><ContentEditor kind="book" id={p.book.id} label="table of contents" icon="list-nested" action="structure.add1"/></Show>
      <Show when={["hadith","trans","tafsir"].includes(p.book.type)}><ContentEditor kind="book" id={p.book.id} action="toc.commentaryArticleAdd" icon="plus" actionLabel="Add introduction article"/></Show>
      <Show when={["trans","tafsir"].includes(p.book.type)}>
        <ContentEditor kind="book" id={p.book.id} action="toc.commentarySurahEnsure" icon="list-nested" actionLabel="Add surah introduction"/>
        <Show when={p.book.source === "local"}><For each={["en","ar"]}>{lang =>
          <ContentEditor kind="book" id={p.book.id} action={"newCommentary." + lang} icon={lang === "en" ? "card-text" : "translate"} actionLabel={"Add " + (lang === "en" ? "English" : "Arabic") + " passage"}/>
        }</For></Show>
      </Show>
      </ActionMenu>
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
              editing() ||
              p.book.title_en ||
              p.book.title ||
              author() ||
              death() ||
              publication() ||
              p.book.aqidah ||
              showCount()
            }
          >
            <div
              class="tafsir-book-meta book-metadata"
              classList={{
                "book-metadata-single": !editing() && !(
                  p.book.title ||
                  p.book.author ||
                  death() ||
                  showCount()
                ),
              }}
            >
              <Show when={editing()} fallback={<>
                <Show when={p.book.title_en}><div innerHTML={html(p.book.title_en)} /></Show>
                <Show when={p.book.title}><div lang="ar" dir="rtl" innerHTML={html(p.book.title)} /></Show>
                <Show when={author() || death()}>
                  <div><span innerHTML={html(author() || "")} />{death() && ` (${englishDeath()})`}</div>
                </Show>
                <Show when={p.book.author || death()}>
                  <div lang="ar" dir="rtl"><span innerHTML={html(p.book.author || "")} />{death() && ` (ت. ${arabicDeath()})`}</div>
                </Show>
                <Show when={publication()}><div>{publication()}</div></Show>
                <Show when={p.book.aqidah}><div innerHTML={html(p.book.aqidah)} /></Show>
              </>}>
                <BookMetadataEditor book={p.book} />
              </Show>
              <Show when={showCount()}>
                <div class="book-metadata-count">
                  <div>{p.book.type === "sirah" ? "Total passages" : "Total ahadith"}: {count()}</div>
                  <div lang="ar" dir="rtl">
                    {p.book.type === "sirah" ? "عدد المقاطع" : "عدد الأحاديث"}: {count()}
                  </div>
                </div>
              </Show>
            </div>
          </Show>
          <BookDescription book={p.book} editableWhenEmpty/>
          <For each={drafts.error ? [] : drafts()}>{r => <div>
            {r.title_en || r.title} <ActionMenu label="Draft actions"><ContentEditor kind="heading" id={r.id} label="introduction draft"/>
            <RecordAction kind="heading" id={r.id} op="toc.commentaryArticleDelete" label="Delete introduction draft" icon="trash"/></ActionMenu>
          </div>}</For>
          <BookBookmark book={p.book} href={location.pathname + location.search} />
        </div>
      </details>
      <nav class="toc-downloads" aria-label="Download book">
        <Icon name="download" /><span>Download</span>
        <a href={download("json")} onClick={event => void downloadEdition(event, "json")} download="" aria-label="Download book as JSON">JSON</a>
        <span aria-hidden="true">·</span>
        <a href={download("epub")} onClick={event => void downloadEdition(event, "epub")} download="" aria-label="Download book as EPUB">EPUB</a>
      </nav>
      <nav class="toc-actions" aria-label="Book actions">
        <a class="ux-secondary-action toc-epub-link" href={readerHref("/epub/" + encodeURIComponent(p.book.alias))}>
          <Icon name="book" /> Read as EPUB
        </a>
        <Show when={p.start}>
          {href => <a class="ux-primary-action" href={href()}>{p.startLabel || "Start reading"}</a>}
        </Show>
      </nav>
    </section>
  );
}

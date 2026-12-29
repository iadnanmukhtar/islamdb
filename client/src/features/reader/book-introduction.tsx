import { For, Show, createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { useBeforeLeave, useLocation } from "@solidjs/router";
import { trackVisibleHeading } from "../../shared/track-visible-heading";
import { bookEntity } from "../../shared/structured-data";
import { Icon } from "../../shared/icon";
import { PageMetadata } from "../../shared/page-metadata";
import { load, type Row } from "../../shared/data";
import { ActionMenu } from "../admin/action-menu";
import { ContentEditor } from "../admin/content-editor";
import { readerResource } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { RecordAction } from "../admin/record-action";
import { ShuruhButton } from "../hadith/shuruh";
import { createLocationBookmarks } from "../account/location-bookmark";
import { searchBookContext } from "../search/search-book-context";
import { BookPage } from "./book-page";
import { SourceHeadingRail } from "./source-heading-rail";
import { BookHeadingMenu, positionHeadingMenu } from "./book-heading-menu";
import { createReaderLanguage, type ColumnLanguage } from "../hadith/language-columns";
import { SurahBrief } from "../quran/surah-brief";
import { IntroductionColumns } from "./introduction-columns";
import { BookBreadcrumbs, headingDigits } from "./book-headings";
import { formatHeadingNumber as number } from "./book-heading-number";
import { publishBookPagination } from "./book-pagination";
import { articleHref } from "./introduction-outline";
import { introductionArticle, introductionReadingLine } from "./introduction-position";

export function introductionMetadata(book: Row, base: string, article?: Row) {
  const heading = title(article);
  return {
    entity: { "@type": "CreativeWork", name: "Introduction", isPartOf: bookEntity(book, base) },
    browserTitle: [book.name_en, article ? "Introduction " + number(article.h2) : "Introduction",
      heading && heading !== "Introduction" && heading],
    title: book.name_en + " | Introduction",
    description: "Read the introduction to " + book.name_en + ".",
  };
}

export function IntroductionArticles(p: {
  data: Row;
  url: string;
  continuation?: boolean;
  language?: ColumnLanguage;
  onLanguageChange: (language?: ColumnLanguage) => void;
}) {
  const IntroductionBookmark = createLocationBookmarks(() => true);
  // A scrolled chapter has a numbered address. Back restores the article's
  // position relative to its own heading, even if it now opens on its own.
  useBeforeLeave(() => {
    const url = window.location.pathname;
    if (p.continuation) return;
    const article = introductionArticle(url);
    if (article) {
      const top = article.getBoundingClientRect().top;
      history.replaceState({ ...history.state, articlePosition: { url, top } }, "");
    }
  });
  createEffect(() => {
    if (!p.data.articleTitles || !p.data.items.length) return;
    const saved = history.state?.articlePosition;
    if (!saved || saved.url !== p.url || location.hash) return;
    const frame = requestAnimationFrame(() => {
      if (location.pathname !== saved.url) return;
      const article = introductionArticle(saved.url);
      if (article) scrollBy({ top: article.getBoundingClientRect().top - saved.top, behavior: "instant" });
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const book = () => p.data.book;
  const base = () => book().alias === "quran" ? "/quran" : p.url.split("?")[0].split("/introduction")[0];
  const introduction = createMemo(() => ({ href: base() + "/introduction", en: "Introduction", ar: "المقدمة" }));
  return <>
    <Show when={!p.continuation}>
      <h1 class="visually-hidden">{book().name_en} | Introduction</h1>
      <BookBreadcrumbs book={book()} href={base()} location={introduction()} />
      <header class="passage-heading passage-section-heading">
        <For each={["en", "ar"] as const}>{lang => (
          <div class="chapter-heading-title" lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
            <h2><a href={introduction().href}>{introduction()[lang]}</a></h2>
          </div>
        )}</For>
      </header>
      <Show when={p.data.tafsirIntroduction && !p.data.tafsirIntroduction.navigationSlug}>
        <a class="ms-3" href={"/notebook?cite=" + encodeURIComponent(p.url.split("?")[0])}>Add to notebook</a>
      </Show>
      <ContentEditor kind="book" id={book().id} action="toc.commentaryArticleAdd" actionLabel="Add introduction article" icon="plus"/>
    </Show>
    <For each={p.data.items}>
      {(r) => (
        <article data-article-id={r.id} data-article-url={articleHref(base(), r)} id={"article-" + number(p.data.articleTitles ? r.h2 : r.sourceH2 ?? r.h2)}>
          <ActionMenu label="Introduction actions" edge>
            <ContentEditor kind="heading" id={r.id} label="introduction"/>
            <RecordAction kind="heading" id={r.id} op="toc.revise" label="Revise introduction" icon="arrow-repeat"/>
            <RecordAction kind="heading" id={r.id} op="toc.commentaryArticleDelete" label="Delete introduction article" icon="trash"/>
          </ActionMenu>
          <div class="passage-heading">
            <h2>
              <Show when={r.title_en}>{number(r.h2)}. </Show>
              <InlineText kind="heading" id={r.id} field="title_en">{r.title_en}</InlineText>
              <Show when={book().alias === "quran"}>
                <a class="btn btn-sm btn-secondary d-inline-flex align-items-center gap-1 ms-2 fw-semibold rounded-2"
                  href={"/quran/" + number(r.sourceH2 ?? r.h2) + "/1"}>
                  <Icon name="study" /> Study
                </a>
              </Show>
              <ShuruhButton entries={r.explanations} heading reference={book().shortName_en + " · Introduction · Article " + number(r.h2)} />
            </h2>
            <h2 lang="ar" dir="rtl">
              <Show when={r.title}>{headingDigits(number(r.h2))}۔ </Show>
              <InlineText kind="heading" id={r.id} field="title">{r.title}</InlineText>
            </h2>
          </div>
          <Show when={book().alias === "quran"}><SurahBrief surah={Number(r.sourceH2 ?? r.h2)} /></Show>
          <IntroductionColumns row={r} language={p.language} onLanguageChange={p.onLanguageChange} />
          <IntroductionBookmark label="Bookmark this introduction" location={{key:"intro:" + r.id, metadata:{
            type:"intro", title:r.title_en || "Introduction", titleAr:r.title, ref:book().shortName_en,
            url:articleHref(base(), r),
          }}} />
        </article>
      )}
    </For>
  </>;
}

const title = (row?: Row) => row?.title_en || row?.title;

export function createIntroductionNavigation(
  base: () => string,
  rows: () => Row[],
  activeId: () => number,
  following: () => Row | undefined,
) {
  const items = createMemo(() => rows().map(row => ({
    id: Number(row.id), level: 2, h2: row.h2, title_en: row.title_en, title: row.title,
    href: articleHref(base(), row),
  })));
  const index = createMemo(() => Math.max(0, items().findIndex(row => row.id === activeId())));
  const current = () => items()[index()];
  const previous = () => items()[index() - 1];
  const next = () => items()[index() + 1] || following();
  const pagination = () => ({
    chapterReader: true,
    previous: previous()?.href, previousTitle: title(previous()),
    next: next()?.href, nextTitle: title(next()),
  });
  // The menu selects the first article even at the unnumbered overview URL.
  const addressedArticle = () => current()?.id === activeId() ? current() : undefined;
  return { items, current, addressedArticle, next, pagination };
}

type IntroductionNavigation = ReturnType<typeof createIntroductionNavigation>;

export function IntroductionMenu(p: { navigation: IntroductionNavigation }) {
  return <Show when={p.navigation.current()}>{current =>
    <BookHeadingMenu navRef={positionHeadingMenu} activeId={current().id} items={p.navigation.items()} canOpen={() => true}
      current={number(current().h2) + " " + (title(current()) || "Introduction")}
      reference={row => number(row.h2)} href={row => row.href} />
  }</Show>;
}

export function IntroductionRail(p: { book: Row; base: string; navigation: IntroductionNavigation; next?: Row }) {
  return <Show when={p.navigation.current()}>{current =>
    <SourceHeadingRail book={p.book} bookHref={p.base} label="Introduction headings"
      chapter={{title_en: "Introduction"}} heading={current()} activeId={current().id}
      items={p.navigation.items()} href={row => row.href} next={p.next && { ...p.next, path: p.next.href }}
      bookLinks={<ContentEditor kind="book" id={p.book.id} action="toc.commentaryArticleAdd" actionLabel="Add introduction article" icon="plus"/>} />
  }</Show>;
}

export function BookIntroduction(p: { data: Row }) {
  const location = useLocation();
  const [language, changeLanguage] = createReaderLanguage();
  const book = () => p.data.book;
  const base = () => book().alias === "quran" ? "/quran" : location.pathname.split("/introduction")[0];
  const quran = () => base().startsWith("/quran/");
  const usesQuranOutline = () => book().type === "quran" || quran();
  const tafsir = () => p.data.tafsirIntroduction;
  const sharh = () => book().type === "sharh";
  const [outline] = readerResource(
    () => sharh() ? "/reader" + base() + "/outline" : tafsir() ? false : usesQuranOutline() ? "/reader/quran/study-outline/1" : "/reader/hadith/" + encodeURIComponent(book().alias) + "/outline",
    load,
  );
  const firstChapter = () => sharh() ? outline()?.chapters?.[0] : tafsir() ? tafsir().first
    : usesQuranOutline() && outline()?.chapter ? { ...outline()!.chapter, href: base() + "/1/1" } : outline()?.items?.find((r: Row) => r.href && r.hasReaderTarget !== false);
  const [visibleId, setVisibleId] = createSignal(0);
  const article = () => p.data.articleTitles && p.data.items[0];
  const more = () => p.data.nextOffset != null
    ? { href: base() + "/introduction?offset=" + p.data.nextOffset, title_en: "More introduction articles" }
    : firstChapter();
  const navigation = createIntroductionNavigation(base, () => p.data.articleTitles || p.data.items || [],
    () => article() ? Number(article().id) : visibleId(), more);
  let content!: HTMLElement;
  createEffect(() => {
    if (p.data.articleTitles || !p.data.items?.length) return;
    const chapter = location.pathname + location.search;
    let entry = chapter;
    const depth = history.state?._depth;
    onCleanup(trackVisibleHeading(
      () => content.querySelectorAll<HTMLElement>("[data-article-url]"),
      article => {
        if (window.location.pathname + window.location.search !== entry || history.state?._depth !== depth) return;
        setVisibleId(window.scrollY > 0 ? Number(article.dataset.articleId) : 0);
        const url = window.scrollY > 0 ? article.dataset.articleUrl! : chapter;
        if (url === entry) return;
        history.replaceState(history.state, "", url);
        entry = url;
      },
      introductionReadingLine,
      content,
    ));
  });
  publishBookPagination(navigation.pagination);
  return <>
    <IntroductionMenu navigation={navigation} />
    <BookPage layout="reader" {...searchBookContext(book(), quran() ? "tafsir" : "b")}
      class="book-introduction" data-tafsir-navigation={tafsir()?.navigationSlug}>
      <PageMetadata coverBook={book()} {...introductionMetadata(book(), base(), article() || navigation.addressedArticle())}
        title={[article() && number(article().h2) + ". " + (title(article()) || "Introduction"), book().name_en, "Introduction"].filter(Boolean).join(" | ")}
        previous={navigation.pagination().previous} next={navigation.pagination().next} />
      <section class="col-lg" ref={content}>
        <IntroductionArticles language={language()} onLanguageChange={changeLanguage} data={p.data} url={location.pathname + location.search} />
        <Show when={article() ? navigation.next() : more()}>
          {(h) => (
            <a data-reader-next href={h().href}>
              Next · {h().title_en || h().title}
            </a>
          )}
        </Show>
      </section>
      <IntroductionRail book={book()} base={base()} navigation={navigation} next={firstChapter()} />
    </BookPage>
  </>;
}

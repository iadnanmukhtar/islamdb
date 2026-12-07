import { readerResource } from "../admin/reader-refresh";
import { bookEntity } from "../../shared/structured-data";
import { PageMetadata } from "../../shared/page-metadata";
import { PagePending } from "../../shared/page-pending";
import { BookPage } from "../reader/book-page";
import { BookContentsHeading, BookSizeIndicator } from "../reader/book-contents-heading";
import { searchBookContext } from "../search/search-book-context";
import { createSignal, onMount, onCleanup, Show } from "solid-js";
import { HttpStatusCode } from "@solidjs/start";

import { useBeforeLeave, useLocation } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { BookDetails } from "../hadith/book-details";
import { publishBookPagination } from "../reader/book-pagination";
import { createQuranToc } from "./quran-toc";

export function QuranBookContents(p: { translation?: boolean }) {
  const loc = useLocation();
  const [data, { refetch }] = readerResource(() => p.translation ? loc.pathname.replace("/quran/", "/reader/quran/translation-contents/") : "/pages" + loc.pathname, async path => {
    try { return { work: await json(path) as Row }; }
    catch (error) {
      const status = (error as { status?: number }).status || 503;
      return { status, message: status === 404 && p.translation ? "Translation not found." : status === 410 ? "Tafsir not found." : "Unable to load book contents." };
    }
  });
  return <Show when={data()} keyed fallback={<PagePending />}>{d =>
    <Show when={d.work} keyed fallback={<section><HttpStatusCode code={d.status || 503}/>
      <p role="alert">{d.message}</p><Show when={d.status !== 410 && d.status !== 404}><button onClick={() => refetch()}>Try again</button></Show></section>}>
      {work => <Contents data={work}/>}
    </Show>}</Show>;
}

function Contents(p: {data: Row}) {
  const loc = useLocation();
  const query = new URLSearchParams(loc.search);
  const translation = p.data.book.type === "trans";
  const toc = createQuranToc(() => true, p.data, query.get("toc") || query.get("view") || query.get("tab") || (translation ? "surahs" : null));
  const [details, setDetails] = createSignal(false);
  const book = p.data.book;
  const entry = loc.pathname + loc.search;
  function save() {
    if (location.pathname + location.search !== entry) return;
    history.replaceState({...history.state, tafsirContents: { entry, view: toc.view(), details: details(), scroll: window.scrollY }}, "");
  }
  useBeforeLeave(save);
  onMount(() => {
    const saved = history.state?.tafsirContents;
    let frame = 0;
    if (saved?.entry === entry) {
      toc.restore(saved.view);
      setDetails(saved.details);
      const restoreScroll = () => {
        if (toc.ready()) window.scrollTo({top: saved.scroll, behavior: "instant"});
        else frame = requestAnimationFrame(restoreScroll);
      };
      frame = requestAnimationFrame(restoreScroll);
    }
    window.addEventListener("pagehide", save);
    onCleanup(() => { cancelAnimationFrame(frame); window.removeEventListener("pagehide", save); });
  });
  publishBookPagination(() => ({
    previous: p.data.previous?.href, previousTitle: p.data.previous?.title,
    next: p.data.next?.href, nextTitle: p.data.next?.title,
  }));
  return <BookPage layout="contents" {...searchBookContext(book, "tafsir")} class="tafsir-contents">
    <PageMetadata entity={bookEntity(book, toc.base)} title={[book.name_en || book.shortName_en, book.author_en].filter(Boolean).join(" | ")}
      description={"Browse " + (book.name_en || book.shortName_en) + (book.author_en ? " by " + book.author_en : "") + ", organized by Quran surah and passage."}
      path={toc.base} previous={p.data.previous?.href} next={p.data.next?.href} />
    <section class="col-lg">
      <BookContentsHeading title={book.name_en || book.shortName_en || book.alias} arabic={book.name || book.shortName}
        indicator={<BookSizeIndicator size={book.size} unit={translation ? "translation" : "tafsir"} />} />
      <toc.MobileSearch/>
      <BookDetails book={book} expanded={details()} onExpandedChange={setDetails} start={toc.firstHref()}/>
      <toc.Contents/>
    </section>
    <toc.Rail/>
  </BookPage>;
}

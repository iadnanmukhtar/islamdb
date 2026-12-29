import { BrowserTitle } from "../../shared/browser-title";
import { NotFound } from "../../shared/not-found";
import { readerResource } from "../admin/reader-refresh";
import { bookEntity } from "../../shared/structured-data";
import { PageMetadata } from "../../shared/page-metadata";
import { PagePending } from "../../shared/page-pending";
import { BookPage } from "../reader/book-page";
import { BookContentsHeading, BookSizeIndicator } from "../reader/book-contents-heading";
import { searchBookContext } from "../search/search-book-context";
import { createSignal, onMount, onCleanup, Show } from "solid-js";
import { HttpStatusCode } from "@solidjs/start";

import { Navigate, useBeforeLeave, useLocation } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { BookDetails } from "../hadith/book-details";
import { publishBookPagination } from "../reader/book-pagination";
import { createQuranToc } from "./quran-toc";
import { isLocalReverseTafsir } from "../../../../shared/tafsir-order";

export function QuranBookContents() {
  const loc = useLocation();
  const [data, { refetch }] = readerResource(() => "/pages" + loc.pathname.replace(/\/$/, ""), async path => {
    try { return { work: await json(path) as Row }; }
    catch (error) {
      const status = (error as { status?: number }).status || 503;
      return { status };
    }
  });
  return <Show when={data()} keyed fallback={<PagePending />}>{d => d.status === 404 || d.status === 410 ? <NotFound status={d.status}/> :
    <Show when={d.work} keyed fallback={<section><HttpStatusCode code={d.status || 503}/>
      <BrowserTitle value="Unable to load book contents" />
      <p role="alert">Unable to load book contents.</p><Show when={(d.status || 503) >= 500}><button onClick={() => refetch()}>Try again</button></Show></section>}>
      {work => work.canonicalHref ? <Navigate href={work.canonicalHref + loc.search + loc.hash}/> : <Contents data={work}/>}
    </Show>}</Show>;
}

function Contents(p: {data: Row}) {
  const loc = useLocation();
  const query = new URLSearchParams(loc.search);
  const toc = createQuranToc(() => true, p.data, query.get("toc") || query.get("view") || query.get("tab"));
  const [details, setDetails] = createSignal(false);
  const book = p.data.book;
  const { base } = toc;
  const translation = !p.data.ranges;
  const entry = loc.pathname + loc.search;
  function save() {
    if (location.pathname + location.search !== entry) return;
    history.replaceState({...history.state, quranBookContents: { entry, view: toc.view(), details: details(), scroll: window.scrollY }}, "");
  }
  useBeforeLeave(save);
  onMount(() => {
    const saved = history.state?.quranBookContents;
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
    studyLocation: translation ? { url: base + "/1/1", reference: "1:1" } : undefined,
    previous: p.data.previous?.href, previousTitle: p.data.previous?.title,
    next: p.data.next?.href, nextTitle: p.data.next?.title,
  }));
  return <BookPage layout="contents" {...searchBookContext(book, "tafsir")} data-reader-quran-book={translation ? book.alias : undefined}
    data-tafsir-navigation={!translation && isLocalReverseTafsir(book) ? book.slug : undefined} class={translation ? "translation-contents" : "tafsir-contents"}>
    <PageMetadata browserTitle={[book.name_en || book.shortName_en || book.alias, "Contents"]} coverBook={book} entity={bookEntity(book, base)} title={[book.name_en || book.shortName_en, book.author_en].filter(Boolean).join(" | ")}
      description={"Browse " + (book.name_en || book.shortName_en) + (book.author_en ? " by " + book.author_en : "") + ", organized by Quran surah and passage."}
      path={base} previous={p.data.previous?.href} next={p.data.next?.href} />
    <section class="col-lg">
      <BookContentsHeading book={book} title={book.name_en || book.shortName_en || book.alias} arabic={book.name || book.shortName}
        indicator={<BookSizeIndicator size={book.size} unit={translation ? "translation" : "tafsir"} />} />
      <BookDetails book={book} expanded={details()} onExpandedChange={setDetails} start={toc.firstHref()}/>
      <toc.Contents/>
    </section>
    <toc.Rail/>
  </BookPage>;
}

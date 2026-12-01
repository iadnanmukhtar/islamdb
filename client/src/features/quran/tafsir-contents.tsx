import { searchBookContext } from "../search/search-book-context";
import { createResource, createSignal, onMount, onCleanup, Show } from "solid-js";
import { HttpStatusCode } from "@solidjs/start";
import { Title } from "@solidjs/meta";
import { useBeforeLeave, useLocation } from "@solidjs/router";
import { json, type Row } from "../../shared/data";
import { BookDetails } from "../hadith/book-details";
import { publishBookPagination } from "../reader/book-pagination";
import { createQuranToc } from "./quran-toc";

export function TafsirContents() {
  const loc = useLocation();
  const [data, { refetch }] = createResource(() => "/pages" + loc.pathname.replace(/\/$/, ""), async path => {
    try { return { work: await json(path) as Row }; }
    catch (error) {
      const status = (error as { status?: number }).status || 503;
      return { status, message: status === 410 ? "Tafsir not found." : "Unable to load Tafsir contents." };
    }
  });
  return <Show when={data()} keyed fallback={<p role="status">Loading Tafsir contents…</p>}>{d =>
    <Show when={d.work} keyed fallback={<section><HttpStatusCode code={d.status || 503}/>
      <p role="alert">{d.message}</p><Show when={d.status !== 410}><button onClick={() => refetch()}>Try again</button></Show></section>}>
      {work => <Contents data={work}/>}
    </Show>}</Show>;
}

function Contents(p: {data: Row}) {
  const loc = useLocation();
  const query = new URLSearchParams(loc.search);
  const toc = createQuranToc(() => true, p.data, query.get("toc") || query.get("view") || query.get("tab"));
  const [details, setDetails] = createSignal(false);
  const book = p.data.book;
  const size = ({ lg: "Large", md: "Medium", sm: "Small" } as Record<string, string>)[book.size];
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
  return <main {...searchBookContext(book, "tafsir")} class="passage-layout row g-0 hadith-contents-layout ux-system ux-book-toc tafsir-contents">
    <Title>{book.name_en || book.shortName_en} · Tafsir contents · IslamDB</Title>
    <section class="col-lg">
      <header class="ux-page-heading ux-book-heading">
        <h1 class="ux-page-title">{book.name_en || book.shortName_en || book.alias} <Show when={size}><span class={"hadith-size-indicator hadith-size-indicator-" + book.size} role="img" title={size + " tafsir"} aria-label={size + " tafsir"}/></Show></h1>
        <p class="toc-arabic-title" lang="ar" dir="rtl">{book.name || book.shortName}</p>
      </header>
      <toc.MobileSearch/>
      <BookDetails book={book} expanded={details()} onExpandedChange={setDetails} start={toc.firstHref()}/>
      <toc.Contents/>
    </section>
    <toc.Rail/>
  </main>;
}

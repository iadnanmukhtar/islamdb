import { ActionMenu } from "../admin/action-menu";
import { RecordAction } from "../admin/record-action";
import { readerResource, segmentLoader } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { bookEntity } from "../../shared/structured-data";
import { PageMetadata, latestRevision, PageUpdated } from "../../shared/page-metadata";
import { BookPage } from "../reader/book-page";
import { searchBookContext } from "../search/search-book-context";
import { For, Show, Suspense, createMemo, createSignal, onCleanup, onMount } from "solid-js";

import { load, type Row } from "../../shared/data";
import { CommentaryBookSwitcher } from "../reader/commentary-book-switcher";
import { PassageField } from "../reader/passage-text";
import { SharhLanguageColumns } from "./sharh-language-columns";
import { ExplanationActions } from "../hadith/explanation-actions";

import { headingNumber, nativeHeadingHref } from "../reader/book-heading-number";
import { ChapterHeading, BookBreadcrumbs } from "../reader/book-headings";
import { BookHeadingMenu } from "../reader/book-heading-menu";
import { SourceHeadingRail } from "../reader/source-heading-rail";
import { publishBookPagination } from "../reader/book-pagination";
import { HadithCard } from "../hadith/hadith-card";

const title = (book: Row) => book.shortName_en || book.name_en || book.alias;

function ExplanationPage(p: {data: Row; url: string}) {
  const d = p.data, book = d.book, entry = d.items[0], chapter = d.context[0];
  const source = chapter?.sourceAlias || entry.parentBook;
  const contents = "/sharh/" + book.alias + "?book=" + encodeURIComponent(source);
  const hadith = d.kind === "hadith";
  const parentHref = "/" + entry.parentBook + ":" + entry.parentNumber;
  const [parent, {refetch}] = readerResource(()=>hadith && parentHref, async () => {
    try { return await load("/pages" + parentHref); } catch { return {failed:true}; }
  });
  const breadcrumb = (h: Row) => contents + (h.level === 1 ? "#toc-chapter-" : "#toc-section-") + h.id;
  const reference = hadith ? entry.parentBook + ":" + entry.parentNumber : (chapter?.sourceName || source) + " §" + headingNumber(d.context.at(-1));
  return <section class="sharh-page" data-passage-url={p.url}>
    <Show when={d.choices.length <= 1}><header class="passage-heading sharh-attribution">
      <div><a href={contents}>{title(book)}</a><small>{book.author_en || book.authorShortName_en} {book.death && " · d. " + book.death + " AH"}</small></div>
      <div lang="ar" dir="rtl"><a href={contents}>{book.shortName || book.name}</a><small>{book.author || book.authorShortName} {book.death && " · ت. " + String(book.death).replace(/\d/g, c => String.fromCharCode(1632 + Number(c))) + " هـ"}</small></div>
      <Show when={book.published_year || book.publisher}><small>{[book.published_year,book.publisher].filter(Boolean).join(", ")}</small></Show>
    </header>
    </Show>
    <For each={d.context}>{h =>
      <ChapterHeading book={{alias:source,type:"hadith"}} heading={h} commentary={(hadith ? "report-" : "entry-") + entry.id}>
        <Show when={h.level === 1}><BookBreadcrumbs book={book} href={contents} headings={d.context} headingHref={breadcrumb}/></Show>
      </ChapterHeading>
    }</For>
    <Show when={hadith}><details class="passage-parallel">
      <summary class="ui-disclosure-summary" aria-label="Primary hadith">
        <span class="sharh-source-summary"><strong>Hadith: {parent()?.book?.shortName_en || entry.parentBook} {entry.parentNumber}</strong> <small lang="ar">الحديث</small>
          <span class="sharh-source-preview" lang="ar" dir="rtl">{parent()?.item?.body?.replace(/\[\^[^\]]*\]|[*_]/g,"")}</span>
        </span>
      </summary>
      <Show when={parent()?.item} fallback={<p role="status">{parent()?.failed ? <>The narration could not load. <button onClick={() => refetch()}>Retry</button></> : "Loading narration…"}</p>}>{item =>
        <HadithCard full embedded book={parent()!.book} item={item()} context={parent()!.context} grades={(parent()!.opinions || parent()!.legacyGrades || parent()!.grades)?.slice(0,1)} also={parent()!.also}/>
      }</Show>
    </details></Show>
    <For each={d.items}>{r => {
      const id = (hadith ? "note-sharh-" : "note-heading-sharh-") + r.id;
      return <article class="reader-commentary sharh-commentary" id={id} aria-label={"Explanation of " + reference}>
        <ActionMenu label="Explanation actions" edge>
        <ContentEditor kind={hadith ? "sharh" : "headingSharh"} id={r.id}/><RecordAction kind={hadith?"sharh":"headingSharh"} id={r.id} op={hadith?"hdith_sharh.revise":"hdith_toc_sharh.revise"} label="Revise explanation" icon="arrow-repeat"/>
        </ActionMenu>
        <SharhLanguageColumns id={id+"-columns"} english={r.text_en} arabic={r.text} render={lang =>
          <section lang={lang} dir={lang==="ar"?"rtl":"ltr"}><InlineText block kind={hadith ? "sharh":"headingSharh"} id={r.id} field={lang==="en"?"text_en":"text"}><PassageField row={r} field={lang==="en"?"text_en":"text"} prefix={id+lang} /></InlineText></section>
        } />
        <Suspense><ExplanationActions entryId={r.id} headingSharh={!hadith} text={r.text_en || r.text}/></Suspense>
      </article>;
    }}</For>
  </section>;
}

export function SharhPassage(p: {data: Row; url: string}) {
  const first = {url:p.url, data:p.data};
  const [pages,setPages] = createSignal([first]), [active,setActive] = createSignal(first);
  const [busy,setBusy] = createSignal(false), [failed,setFailed] = createSignal(false);
  let main!: HTMLElement, sentinel!: HTMLDivElement, disposed = false;
  const [headingsBar, setHeadingsBar] = createSignal<HTMLElement>();
  const last = () => pages().at(-1)!;
  const next = () => last().data.navigation.next;
  const current = () => active().data;
  const chapter = () => current().context[0];
  const [rail] = readerResource(() => chapter() && "/reader/hadith/"+chapter().sourceAlias+"/outline/"+Number(chapter().h1),load);
  const [chapters] = readerResource(() => chapter()?.sourceAlias && "/reader/hadith/"+chapter().sourceAlias+"/outline",load);
  const sectionRows = (): Row[] => {
    const rows: Row[] = (rail()?.items || []).filter((h: Row) => h.hasReaderTarget !== false);
    const missing = current().context.filter((h: Row) => h.level > 1 && !rows.some(row => Number(row.id) === Number(h.id)));
    if (!missing.length) return rows;
    return [...rows,...missing.map((h:Row) => ({...h,path:nativeHeadingHref(h.sourceAlias, h)}))]
      .sort((a,b) => Number(a.h2)-Number(b.h2) || Number(a.h3)-Number(b.h3) || Number(a.h4)-Number(b.h4));
  };
  const flat = () => !!rail() && !sectionRows().length;
  const items = (): Row[] => flat() ? chapters()?.items || [] : sectionRows();
  const selected = () => current().context.at(-1);
  const sourceBook = () => ({alias:chapter()?.sourceAlias, shortName_en:chapter()?.sourceName});
  const railHref = (h: Row) => {
    if (h.level < 3) return h.path || h.href;
    const offset = Math.floor((h.itemOffset || 0)/50)*50;
    return nativeHeadingHref(sourceBook().alias, {...h, level: 2}) + (offset ? "?o="+offset : "") + "#heading-"+h.id;
  };
  const chapterIndex = () => (chapters()?.items || []).findIndex((h:Row) => Number(h.h1)===Number(chapter()?.h1));
  publishBookPagination(() => ({chapterReader:true, previous:current().navigation.prev, next:current().navigation.next,
    previousTitle:current().navigation.prevTitle, nextTitle:current().navigation.nextTitle}));
  const revision = () => latestRevision(current().items.map((r: Row) => r.content_updated_at));
  const referenceLabel = () => {
    const entry = current().items[0];
    const book = chapter()?.sourceName || entry.parentBook;
    return current().kind === "hadith" ? book + " " + entry.parentNumber : book + " §" + headingNumber(selected());
  };
  const pageTitle = createMemo(() => [referenceLabel(), current().kind === "heading" && selected()?.title_en, title(current().book)].filter(Boolean).join(" | "));
  const loadSegment=segmentLoader();
  async function append() {
    const url = next();
    if (!url || busy() || pages().some(page => page.url === url)) return;
    setBusy(true); setFailed(false);
    try {
      const data = await loadSegment("/pages"+url);
      if (!disposed && data.book.alias === first.data.book.alias) setPages([...pages(),{url,data}]);
    } catch { if (!disposed) setFailed(true); }
    finally { if (!disposed) setBusy(false); }
  }
  onMount(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const nodes = main.querySelectorAll<HTMLElement>("[data-passage-url]");
      let index = 0;
      while (index+1 < nodes.length && nodes[index+1].getBoundingClientRect().top < innerHeight * .35) index++;
      const page = pages()[index];
      if (page && active() !== page) {
        setActive(page);
        history.replaceState(history.state,"",page.url);
      }
      if (scrollY > 0 && sentinel.getBoundingClientRect().top < innerHeight + 400 && !failed()) void append();
    }
    const scroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    window.addEventListener("scroll",scroll,{passive:true});
    onCleanup(() => { disposed=true; window.removeEventListener("scroll",scroll); cancelAnimationFrame(frame); });
  });
  return <>
    <Suspense><Show when={selected()}><BookHeadingMenu navRef={setHeadingsBar} current={selected().title_en || selected().title || "Section"}
      activeId={Number(flat() ? chapter()?.id : selected().id)} items={items()} href={railHref} canOpen={h => !!railHref(h)}/></Show></Suspense>
    <BookPage layout="reader" {...searchBookContext(current().book, "b")} ref={main} class="sharh-layout ux-system">
    <PageMetadata coverBook={current().book} entity={{ "@type": "CreativeWork", "@id": active().url.split("?")[0] + "#commentary", name: pageTitle(),
      isPartOf: bookEntity(current().book, "/sharh/" + encodeURIComponent(current().book.alias)),
      about: current().kind === "hadith" ? { "@id": "/" + current().items[0].parentBook + ":" + current().items[0].parentNumber + "#passage" } : undefined }}
      browserTitle={[referenceLabel(), title(current().book), current().kind === "heading" && selected()?.title_en]}
      title={pageTitle()} description={title(current().book) + " — " + referenceLabel() + ": " + current().items.map((row: Row) => row.text_en || row.text).join(" ")}
      path={active().url.split("?")[0]} article modified={revision()} previous={current().navigation.prev} next={current().navigation.next} />
    <section class="col-lg">
      <h1 class="visually-hidden">{pageTitle()}</h1>
      <Show when={current().choices.length > 1}><CommentaryBookSwitcher authorPicker headingsBar={headingsBar()} choices={current().choices} alias={current().book.alias}
        title={title(current().book)} passage={active().url}/></Show>
      <For each={pages()}>{page => <Suspense fallback={<p role="status">Loading explanation…</p>}><ExplanationPage {...page}/></Suspense>}</For>
      <div ref={sentinel} aria-live="polite">{busy() && "Loading next explanation…"}{failed() && <>The next explanation could not load. <button onClick={append}>Retry</button></>}</div>
      <Show when={next()}>{url => <a class="visually-hidden-focusable" href={url()}>{last().data.navigation.nextTitle} →</a>}</Show>
      <PageUpdated date={revision()} />
    </section>
    <Suspense><Show when={chapter()}><SourceHeadingRail book={sourceBook()} chapter={chapter()} heading={selected()}
      items={items()} activeId={Number(flat() ? chapter().id : selected().id)} href={railHref} flat={flat()}
      previous={chapters()?.items[chapterIndex()-1]} next={chapterIndex() >= 0 ? chapters()?.items[chapterIndex()+1] : undefined}/></Show></Suspense>
  </BookPage></>;
}

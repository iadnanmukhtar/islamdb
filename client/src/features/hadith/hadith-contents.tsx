import { BookShuruh, ShuruhButton } from "./shuruh";
import { BookContentsTabs } from "../reader/book-contents-tabs";
import { PassageField } from "../reader/passage-text";
import { ActionMenu } from "../admin/action-menu";
import { readerResource } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { RecordAction } from "../admin/record-action";
import { ContentEditor, editorEnabled } from "../admin/content-editor";
import { bookEntity } from "../../shared/structured-data";
import { PageMetadata, latestRevision } from "../../shared/page-metadata";
import { BookPage } from "../reader/book-page";
import { BookContentsHeading, BookSizeIndicator } from "../reader/book-contents-heading";
import { searchBookContext } from "../search/search-book-context";
import { createLocationBookmarks } from "../account/location-bookmark";
import { BookOutlineRow, outlineCode as code } from "../reader/book-outline-row";
import { formatHeadingNumber as number } from "../reader/book-heading-number";
import { BookHeadingRail } from "../reader/book-heading-rail";
import {
  For,
  Show,

  createMemo,
  createSignal,
  onMount,
  onCleanup,
  createEffect,
} from "solid-js";
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import { load, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { BookCollectionNav } from "../library/book-collection-nav";
import { FilterSearch } from "../../shared/filter-search";
import { normalizeContentFilter } from "../quran/quran-toc";
import { publishBookPagination } from "../reader/book-pagination";
import { BookDetails } from "./book-details";
import { LanguageColumns, type ColumnLanguage } from "./language-columns";
import { topicHref } from "./canonical-location";
import { CanonicalOutline, canonicalMatches } from "./canonical-contents";

const matches = (r: Row, term: string) =>
  normalizeContentFilter(
    [code(r), r.start, r.title_en, r.title].join(" "),
  ).includes(term);
const abbreviated = (title: string, max: number) =>
  title?.length > max ? title.slice(0, max) + "…" : title;
type TocState = {
  alias: string;
  filter: string;
  expanded: number[];
  collapsed: number[];
  canonicalBranches?: Record<string, boolean>;
  details: boolean;
  outlineLanguage?: ColumnLanguage;
  y: number;
  rail: number;
};

export function HadithToc(p: { data: Row }) {
  return (
    <Show when={p.data.book.alias} keyed>
      {(_alias) => <BookContents data={p.data} />}
    </Show>
  );
}
async function readOutline(path: string): Promise<Row> {
  try {
    return await load(path);
  } catch {
    return { unavailable: true };
  }
}
function BookContents(p: { data: Row }) {
  const book = p.data.book,
    collection = book.type === "sirah" ? "history" : "hadith";
  const base = "/reader/hadith/" + encodeURIComponent(book.alias) + "/outline";
  const indexBook = book.alias === "index";
  const [roots, { refetch: reloadRoots }] = readerResource(() => !indexBook && base, readOutline,
  );
  const loc = useLocation();
  const navigate = useNavigate();
  const [canonical] = readerResource(() => !indexBook && book.type === "hadith" && "/books/" + encodeURIComponent(book.alias) + "/canonical-toc/outline", load);
  const topics = createMemo<Row[]>(() => indexBook
    ? (p.data.canonicalHeadings || []).map((h: Row) => ({...h, id: h.topic}))
    : canonical()?.topics || []);
  const alternate = () => topics().length > 0 && (book.alias === "index" || new URLSearchParams(loc.search).get("view") === "canonical");
  const view = () => alternate() ? "canonical" : "original";
  const chapters = (): Row[] => roots()?.items || [];
  const [filter, setFilter] = createSignal(""),
    [expanded, setExpanded] = createSignal<number[]>([]);
  const [collapsed, setCollapsed] = createSignal<number[]>([]),
    [details, setDetails] = createSignal(false);
  const [canonicalBranches, setCanonicalBranches] = createSignal<Record<string, boolean>>({});
  const [outlineLanguage, setOutlineLanguage] = createSignal<ColumnLanguage>();
  const bilingualOutline = () => chapters().some(row => row.title?.trim()) &&
    chapters().some(row => row.title_en?.trim());
  const term = () => normalizeContentFilter(filter());
  const filteredTopics = createMemo(() => canonicalMatches(topics(),term()));
  const [children, { refetch: reloadChildren }] = readerResource(
    () => (!alternate() && term() ? base + "/children" : false),
    readOutline,
    { initialValue: {} as Row },
  );
  const intros: Row[] =
    p.data.introductions || (p.data.introduction ? [p.data.introduction] : []);
  const introHref = (i: Row) =>
    "/" +
    book.alias +
    "/introduction" +
    (intros.length > 1 ? "#article-" + number(i.h2) : "");
  const introVisible = (i: Row) =>
    !term() ||
    normalizeContentFilter(
      ["Ci", i.title_en || "Introduction", i.title || "المقدمة"].join(" "),
    ).includes(term());
  const matching = createMemo(() => {
    const groups = new Map<number, Row[]>();
    const parents = new Set(
      chapters()
        .filter((c) => matches(c, term()))
        .map((c) => Number(c.h1)),
    );
    for (const r of (children.latest?.items || []) as Row[]) {
      const key = Number(r.h1);
      if (parents.has(key) || matches(r, term())) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(r);
      }
    }
    return groups;
  });
  const found = (c: Row) =>
    !term() || matches(c, term()) || matching().has(Number(c.h1));
  const changeFilter = (value: string) => {
    setFilter(value);
    setCollapsed([]);
  };
  const toggle = (list: number[], id: number) =>
    list.includes(id) ? list.filter((n) => n !== id) : [...list, id];
  let rail!: HTMLElement, contents!: HTMLElement;
  const [active, setActive] = createSignal<number>();
  const [restore, setRestore] = createSignal<TocState>();
  const [bound, setBound] = createSignal(false);
  let depth: number;
  function save() {
    if (
      !bound() ||
      history.state?._depth !== depth ||
      location.pathname !== "/" + book.alias
    )
      return;
    const state: TocState = {
      alias: book.alias,
      filter: filter(),
      expanded: expanded(),
      collapsed: collapsed(),
      canonicalBranches: canonicalBranches(),
      details: details(),
      outlineLanguage: outlineLanguage(),
      y: scrollY,
      rail: rail?.scrollTop || 0,
    };
    history.replaceState({ ...history.state, bookContents: state }, "");
  }
  useBeforeLeave(save);
  onMount(() => {
    function bind() {
      if (location.pathname !== "/" + book.alias) return;
      depth = history.state?._depth;
      const previous = history.state?.bookContents as TocState | undefined;
      if (previous && previous.alias === book.alias) {
        setFilter(previous.filter);
        setExpanded(previous.expanded);
        setCollapsed(previous.collapsed);
        setCanonicalBranches(previous.canonicalBranches || {});
        setDetails(previous.details);
        setOutlineLanguage(previous.outlineLanguage);
        setRestore(previous);
      }
      setBound(true);
    }
    const bindFrame =
      location.pathname === "/" + book.alias
        ? (bind(), 0)
        : requestAnimationFrame(bind);
    let frame = 0;
    const update = () => {
      frame = 0;
      const rows = Array.from(
        contents.querySelectorAll<HTMLElement>((alternate() ? "#canonical-toc" : "#toc") + " [data-chapter]"),
      );
      const row =
        rows.findLast((r) => r.getBoundingClientRect().top <= 160) || rows[0];
      setActive(row ? Number(row.dataset.chapter) : undefined);
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resize = new ResizeObserver(scroll);
    resize.observe(contents);
    createEffect(() => {
      if (alternate()) filteredTopics();
      else chapters();
      scroll();
    });
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("pagehide", save);
    document.addEventListener("scrollend", save, true);
    onCleanup(() => {
      cancelAnimationFrame(bindFrame);
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("scrollend", save, true);
    });
  });
  // Back can leave the page without a link click. Store UI changes on this entry as they happen.
  createEffect(() => {
    if (bound() && !restore()) save();
  });
  createEffect(() => {
    const previous = restore();
    if (!previous || !roots()) return;
    if (new URLSearchParams(loc.search).get("view") === "canonical" && canonical.loading) return;
    if (!alternate() && term() && !children.latest?.items) return;
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: previous.y, behavior: "instant" });
      rail.scrollTop = previous.rail;
      setRestore(undefined);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  function titleCells(english: string, arabic: string, id: unknown, href?: string, row?: Row) {
    // A row with only one translation stays readable in every column view.
    const tools = () => row && <Show when={editorEnabled("book", book.id)}>
      <ActionMenu label="Heading actions">
      <Show when={row.level < 3}><ContentEditor kind="book" id={book.id} preset={{parentId:String(id)}} action={"structure.add" + (Number(row.level)+1)} actionLabel={row.level === 1 ? "Add section under this chapter" : "Add subsection under this section"} icon="plus"/></Show>
      <ContentEditor kind="book" id={book.id} underHeading={String(id)} action="structure.assign" actionLabel="Move items under this heading" icon="list-ul"/>
      <Show when={!Number(book.virtual)}>
        <For each={["up","down"]}>{direction => <RecordAction kind="book" id={book.id} op="structure.moveHeading" preset={{headingId:String(id),direction}} label={"Move heading " + direction} icon={"chevron-" + direction}/>}</For>
        <ContentEditor kind="book" id={book.id} underHeading={String(id)} action="structure.moveItem" actionLabel="Reorder items under this heading" icon="list-ol"/>
      </Show>
      <RecordAction kind="book" id={book.id} op="structure.delete" preset={{headingId:String(id)}} label="Delete empty heading" icon="trash"/>
        </ActionMenu></Show>;
    const both = () => !!(english && arabic) && !outlineLanguage();
    const title = (value: string, max: number) => href
      ? <a href={href} title={value}>{abbreviated(value, max)}</a>
      : <span title={value}>{abbreviated(value, max)}</span>;
    return <>
      <Show when={english && (!arabic || outlineLanguage() !== "ar")}>
        <td class="toc-outline-cell" lang="en" colSpan={both() ? 1 : 2}><InlineText kind="heading" id={id} field="title_en">{title(english, 75)}</InlineText>{tools()}</td>
      </Show>
      <Show when={arabic && (!english || outlineLanguage() !== "en")}>
        <td lang="ar" dir="rtl" colSpan={both() ? 1 : 2}><InlineText kind="heading" id={id} field="title">{title(arabic, 150)}</InlineText>{(!english || outlineLanguage() === "ar") && tools()}</td>
      </Show>
    </>;
  }
  function chapter(c: Row) {
    const id = Number(c.h1);
    const open = () =>
      term()
        ? !!matching().get(id)?.length && !collapsed().includes(id)
        : expanded().includes(id);
    const [sub, { refetch: reloadSection }] = readerResource(
      () => (!term() && expanded().includes(id) ? base + "/" + id : false),
      readOutline,
      { initialValue: {} as Row },
    );
    function row(r: Row, root: boolean) {
      const href = root && !r.start ? undefined : r.href;
      return (
        <BookOutlineRow heading={r} chapterId={root ? id : undefined} open={open()}
          disclosureLabel={root && c.firstSection != null ? "chapter " + id : undefined}
          toggle={() => term() ? setCollapsed(toggle(collapsed(), id)) : setExpanded(toggle(expanded(), id))}>
          {titleCells(r.title_en || (!r.title ? (root ? "Chapter" : "Passage") : ""), r.title, r.id, href,r)}
        </BookOutlineRow>
      );
    }
    return (
      <Show when={found(c)}>
        {row(c, true)}
        <Show
          when={open() && !term() && (sub.loading || sub.latest?.unavailable)}
        >
          <tr>
            <td colSpan={4}>
              <Show
                when={sub.latest?.unavailable}
                fallback={<span role="status">Loading sections…</span>}
              >
                <span role="alert">
                  Sections could not load.{" "}
                  <button onClick={() => reloadSection()}>Try again</button>
                </span>
              </Show>
            </td>
          </tr>
        </Show>
        <Show when={open()}>
          <For each={term() ? matching().get(id) : sub.latest?.items}>
            {(r) => row(r, false)}
          </For>
        </Show>
      </Show>
    );
  }
  return (
    <>
      <BookCollectionNav collection={collection} />
      <BookPage layout="contents" {...searchBookContext(book, "b")} class="hadith-contents-layout">
        <PageMetadata entity={bookEntity(book, "/" + book.alias)} title={[book.name_en, book.author_en].filter(Boolean).join(" | ")} path={"/" + book.alias}
          description={"Browse the table of contents for " + book.name_en + ", with chapter and section links to " + (book.type === "hadith" ? "Arabic hadith and English translations." : "the historical text and translations.")}
          modified={latestRevision([book.content_lastmod])} />
        <section ref={contents} class="col-lg">
          <BookContentsHeading book={book} title={book.name_en} arabic={book.name}
            indicator={<><BookSizeIndicator size={book.size} unit={book.type === "sirah" ? "passages" : "hadith"} />
              <Show when={book.type === "hadith" && book.alias !== "index"}><BookShuruh book={book} /></Show></>} />
          <FilterSearch mobile label="Filter chapter table" placeholder="Search chapters" value={filter()} onChange={changeFilter} />
          <BookDetails
            book={book}
            expanded={details()}
            onExpandedChange={setDetails}
            start={alternate() ? topicHref(book.alias, topics()[0].id) : chapters().find((chapter) => chapter.start)?.href}
          />
          <Show when={topics().length && book.alias !== "index"}>
            <BookContentsTabs id="hadith-toc-view-tabs" labels={{original: "Original", canonical: "Canonical"}}
              selected={view()} onSelect={key => {
                if (key !== view()) navigate("/" + book.alias + (key === "canonical" ? "?view=canonical" : ""), {scroll: false});
              }} />
          </Show>
          <div role={topics().length && book.alias !== "index" ? "tabpanel" : undefined} id={"toc-view-" + view()}
            aria-labelledby={topics().length && book.alias !== "index" ? "toc-tab-" + view() : undefined}>
          <h2 class="ux-section-title">Chapters</h2>
          <Show when={alternate() || bilingualOutline()}>
            <LanguageColumns label="Chapter title languages" controls={alternate() ? "canonical-toc" : "toc"} only={outlineLanguage()} onChange={setOutlineLanguage} />
          </Show>
          <Show when={alternate()}><CanonicalOutline alias={book.alias} topics={filteredTopics()} term={term()} only={outlineLanguage()}
            overrides={canonicalBranches()} onChange={setCanonicalBranches}/></Show>
          <Show when={!indexBook}><div hidden={alternate()}>
          <table id="toc" class="hadith-contents-table ux-toc-table">
            <colgroup><col class="toc-start-column" /><col class="toc-number-column" /><col /><col /></colgroup>
            <tbody>
              <For each={intros.filter(introVisible)}>
                {(i) => (
                  <tr>
                    <td />
                    <td class="book-outline-number">Ci</td>
                    {titleCells(i.title_en || "Introduction", i.title || "المقدمة", i.id, introHref(i))}
                  </tr>
                )}
              </For>
              <For each={chapters()}>{chapter}</For>
            </tbody>
          </table>
          <Show
            when={
              roots()?.unavailable || (term() && children.latest?.unavailable)
            }
          >
            <p role="alert">
              Chapters could not load.{" "}
              <button
                onClick={() =>
                  roots()?.unavailable ? reloadRoots() : reloadChildren()
                }
              >
                Try again
              </button>
            </p>
          </Show>
          <Show when={roots.loading || children.loading}>
            <p role="status">Loading chapters…</p>
          </Show>
          <Show
            when={
              roots()?.items &&
              !(term() && children.latest?.unavailable) &&
              !children.loading &&
              !chapters().some(found) &&
              !intros.some(introVisible)
            }
          >
            <p role="status">
              {term() ? "No matching entries." : "No chapters available."}
            </p>
          </Show>
          </div></Show>
          </div>
        </section>
        <BookHeadingRail class="col-lg-3" label="Contents" listRef={el => rail = el}
          title="Book contents" header={<FilterSearch label="Search chapters" value={filter()} onChange={changeFilter} />}>
          <Show when={alternate()}><For each={filteredTopics().filter(t => !t.parent)}>{t =>
            <a aria-current={active() === Number(t.code) ? "location" : undefined} href={topicHref(book.alias,t.id)}>{t.code} {t.title_en}</a>}</For></Show>
          <Show when={!alternate()}>
            <For each={intros.filter(introVisible)}>
              {(i) => (
                <a href={introHref(i)}>
                  {i.title_en || i.title || "Introduction"}
                </a>
              )}
            </For>
            <For each={chapters().filter(found)}>
              {(h) => (
                <a
                  data-index={Number(h.h1)}
                  aria-current={
                    active() === Number(h.h1) ? "location" : undefined
                  }
                  href={h.href}
                  dir="auto"
                >
                  {number(h.h1)} {h.title_en || h.title || "Chapter"}
                </a>
              )}
            </For>
          </Show>
        </BookHeadingRail>
      </BookPage>
    </>
  );
}

export function introductionMetadata(book: Row, base: string) {
  return {
    entity: { "@type": "CreativeWork", name: "Introduction", isPartOf: bookEntity(book, base) },
    title: book.name_en + " | Introduction",
    description: "Read the introduction to " + book.name_en + ".",
  };
}

export function IntroductionArticles(p: { data: Row; url: string; continuation?: boolean }) {
  const IntroductionBookmark = createLocationBookmarks(() => true);
  const book = () => p.data.book;
  const base = () => p.url.split("?")[0].replace(/\/introduction$/, "");
  return <>
    <Show when={!p.continuation}>
      <header class="passage-heading">
        <h1>
          <a href={base()}>{book().name_en}</a>
        </h1>
        <p lang="ar" dir="rtl">
          <a href={base()}>{book().title || book().shortName}</a>
        </p>
      </header>
      <nav aria-label="Breadcrumb">
        <a href={base()}>{book().shortName_en}</a> <Icon name="chevron-right" /> Introduction
        <Show when={p.data.tafsirIntroduction && !p.data.tafsirIntroduction.navigationSlug}>
          <a class="ms-3" href={"/notebook?cite=" + encodeURIComponent(p.url.split("?")[0])}>Add to notebook</a>
        </Show>
      </nav>
      <ContentEditor kind="book" id={book().id} action="toc.commentaryArticleAdd" actionLabel="Add introduction article" icon="plus"/>
    </Show>
    <For each={p.data.items}>
      {(r) => (
        <article id={"article-" + number(r.h2)}>
          <ActionMenu label="Introduction actions" edge>
            <ContentEditor kind="heading" id={r.id} label="introduction"/>
          <RecordAction kind="heading" id={r.id} op="toc.revise" label="Revise introduction" icon="arrow-repeat"/>
          <RecordAction kind="heading" id={r.id} op="toc.commentaryArticleDelete" label="Delete introduction article" icon="trash"/>
          </ActionMenu>
          <div class="passage-heading">
            <h2><InlineText kind="heading" id={r.id} field="title_en">{r.title_en}</InlineText>
              <ShuruhButton entries={r.explanations} heading reference={book().shortName_en + " · Introduction · Article " + number(r.h2)} />
            </h2>
            <h2 lang="ar" dir="rtl">
              <InlineText kind="heading" id={r.id} field="title">{r.title}</InlineText>
            </h2>
          </div>
          <div class="passage-columns">
            <InlineText block kind="heading" id={r.id} field="intro_en"><PassageField row={r} field="intro_en" /></InlineText>
            <InlineText block kind="heading" id={r.id} field="intro"><PassageField row={r} field="intro" /></InlineText>
          </div>
          <IntroductionBookmark label="Bookmark this introduction" location={{key:"intro:" + r.id, metadata:{
            type:"intro", title:r.title_en || "Introduction", titleAr:r.title, ref:book().shortName_en,
            url:p.url + "#article-" + number(r.h2),
          }}} />
        </article>
      )}
    </For>
  </>;
}

export function IntroductionRail(p: { book: Row; base: string; items: Row[]; next?: Row }) {
  return (
      <BookHeadingRail class="col-lg-3" label="Introduction headings" header={<a class="book-heading-group" href={p.base}>{p.book.shortName_en}</a>}>
        <ContentEditor kind="book" id={p.book.id} action="toc.commentaryArticleAdd" actionLabel="Add introduction article" icon="plus"/>
        <For each={p.items}>
          {(r) => (
            <a href={"#article-" + number(r.h2)}>
              {r.title_en || r.title || "Introduction"}
            </a>
          )}
        </For>
        <Show when={p.next}>
          {(h) => (
            <a href={h().href}>
              <Show when={!h().invocation}>{number(h().h1)} </Show>{h().title_en || h().title}
            </a>
          )}
        </Show>
      </BookHeadingRail>
  );
}

export function BookIntroduction(p: { data: Row }) {
  const location = useLocation();
  const book = () => p.data.book;
  const base = () => location.pathname.replace(/\/introduction$/, "");
  const quran = () => base().startsWith("/quran/");
  const tafsir = () => p.data.tafsirIntroduction;
  const sharh = () => book().type === "sharh";
  const [outline] = readerResource(
    () => sharh() ? "/reader" + base() + "/outline" : tafsir() ? false : quran() ? "/reader/quran/study-outline/1" : "/reader/hadith/" + encodeURIComponent(book().alias) + "/outline",
    load,
  );
  const next = () => sharh() ? outline()?.chapters?.[0] : tafsir() ? tafsir().first
    : quran() && outline()?.chapter ? { ...outline()!.chapter, href: base() + "/1/1" } : outline()?.items?.[0];
  publishBookPagination(() => ({
    next: next()?.href,
    nextTitle: next()?.title_en || next()?.title,
  }));
  return (
    <BookPage layout="detail" {...searchBookContext(book(), quran() ? "tafsir" : "b")}
      class="book-introduction" data-tafsir-navigation={tafsir()?.navigationSlug}>
      <PageMetadata {...introductionMetadata(book(), base())} next={next()?.href} />
      <section class="col-lg">
        <IntroductionArticles data={p.data} url={location.pathname + location.search} />
        <Show when={p.data.nextOffset != null}>
          <a href={"?offset=" + p.data.nextOffset}>
            More introduction articles
          </a>
        </Show>
        <Show when={next()}>
          {(h) => (
            <a data-reader-next href={h().href}>
              Next · {h().title_en || h().title}
            </a>
          )}
        </Show>
      </section>
      <IntroductionRail book={book()} base={base()} items={p.data.items} next={next()} />
    </BookPage>
  );
}

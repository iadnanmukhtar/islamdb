import { IntroductionLink, IntroductionOutline, matchingArticles } from "../reader/introduction-outline";
import { BookShuruh } from "./shuruh";
import { BookContentsTabs } from "../reader/book-contents-tabs";
import { ActionMenu } from "../admin/action-menu";
import { readerResource } from "../admin/reader-refresh";
import { trackVisibleHeading } from "../../shared/track-visible-heading";
import { RecordAction } from "../admin/record-action";
import { ContentEditor, editorEnabled } from "../admin/content-editor";
import { bookEntity } from "../../shared/structured-data";
import { PageMetadata, latestRevision } from "../../shared/page-metadata";
import { BookPage } from "../reader/book-page";
import { BookContentsHeading, BookSizeIndicator } from "../reader/book-contents-heading";
import { searchBookContext } from "../search/search-book-context";
import { BookOutlineRow, BookOutlineTitles, normalizeContentFilter, outlineCode as code, type OutlineKey } from "../reader/book-outline-row";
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
import { BookCollectionNav } from "../library/book-collection-nav";
import { InlineFilter } from "../../shared/filter-search";
import { BookDetails } from "./book-details";
import { LanguageColumns, type ColumnLanguage } from "./language-columns";
import { topicHref } from "./canonical-location";
import { CanonicalOutline, canonicalMatches } from "./canonical-contents";

const matches = (r: Row, term: string) =>
  normalizeContentFilter(
    [code(r), r.start, r.title_en, r.title].join(" "),
  ).includes(term);
type TocState = {
  alias: string;
  filter: string;
  expanded: OutlineKey[];
  collapsed: OutlineKey[];
  sections?: string[];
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
  const hasTabs = () => topics().length > 0 && !indexBook;
  const alternate = () => topics().length > 0 && (book.alias === "index" || new URLSearchParams(loc.search).get("view") === "canonical");
  const view = () => alternate() ? "canonical" : "original";
  const chapters = (): Row[] => roots()?.items || [];
  const [filter, setFilter] = createSignal(""),
    [expanded, setExpanded] = createSignal<OutlineKey[]>([]);
  const [sections, setSections] = createSignal<string[]>([]);
  const [collapsed, setCollapsed] = createSignal<OutlineKey[]>([]),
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
  const articles = () => matchingArticles(intros, term());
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
  const chapterFilter = {
    label: "Search chapters",
    get value() { return filter(); }, onChange: changeFilter,
  };
  const isOpen = (id: OutlineKey) => term() ? !collapsed().includes(id) : expanded().includes(id);
  function toggle(id: OutlineKey) {
    const update = (list: OutlineKey[]) => list.includes(id) ? list.filter(n => n !== id) : [...list, id];
    if (term()) setCollapsed(update);
    else setExpanded(update);
  }
  let rail!: HTMLElement, contents!: HTMLElement;
  const [active, setActive] = createSignal<string>();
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
      sections: sections(),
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
        setSections(previous.sections || []);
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
    createEffect(() => {
      const selector = (alternate() ? "#canonical-toc" : "#toc") + " [data-chapter]";
      if (alternate()) filteredTopics();
      else { chapters(); term(); }
      onCleanup(trackVisibleHeading(
        () => contents.querySelectorAll<HTMLElement>(selector),
        row => setActive(row.dataset.chapter),
        () => 160,
        contents,
      ));
    });
    window.addEventListener("pagehide", save);
    document.addEventListener("scrollend", save, true);
    onCleanup(() => {
      cancelAnimationFrame(bindFrame);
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
  function headingTools(row: Row) {
    const id = row.id;
    return <Show when={editorEnabled("book", book.id)}>
      <ActionMenu label="Heading actions">
      <Show when={row.level < 4}><ContentEditor kind="book" id={book.id} preset={{parentId:String(id)}} action={"structure.add" + (Number(row.level)+1)} actionLabel={row.level === 1 ? "Add section under this chapter" : row.level === 2 ? "Add subsection under this section" : "Add topic under this subsection"} icon="plus"/></Show>
      <ContentEditor kind="book" id={book.id} underHeading={String(id)} action="structure.assign" actionLabel="Move items under this heading" icon="list-ul"/>
      <Show when={!Number(book.virtual)}>
        <For each={["up","down"]}>{direction => <RecordAction kind="book" id={book.id} op="structure.moveHeading" preset={{headingId:String(id),direction}} label={"Move heading " + direction} icon={"chevron-" + direction}/>}</For>
        <ContentEditor kind="book" id={book.id} underHeading={String(id)} action="structure.moveItem" actionLabel="Reorder items under this heading" icon="list-ol"/>
      </Show>
      <RecordAction kind="book" id={book.id} op="structure.delete" preset={{headingId:String(id)}} label="Delete empty heading" icon="trash"/>
        </ActionMenu></Show>;
  }
  function chapter(c: Row) {
    const id = Number(c.h1);
    const open = () => isOpen(id) && (!term() || !!matching().get(id)?.length);
    const [sub, { refetch: reloadSection }] = readerResource(
      () => (!term() && expanded().includes(id) ? base + "/" + id : false),
      readOutline,
      { initialValue: {} as Row },
    );
    const rows = (): Row[] => open() && !term() ? sub.latest?.items || [] : [];
    const keyFor = (r: Row, level = Number(r.level)) =>
      [id, r.h2, r.h3, r.h4].slice(0, level).join(":");
    const branches = createMemo(() => {
      const parents = new Set(rows().map(r => keyFor(r)));
      const keys = new Set<string>();
      for (const r of rows()) {
        const parent = keyFor(r, r.level - 1);
        if (r.level > 2 && parents.has(parent)) keys.add(parent);
      }
      return keys;
    });
    const visible = createMemo(() => {
      if (term()) return matching().get(id);
      const expanded = new Set(sections());
      return rows().filter(r => {
        // Standalone headings remain visible when an intermediate parent is missing.
        for (let level = 2; level < r.level; level++) {
          const key = keyFor(r, level);
          if (branches().has(key) && !expanded.has(key)) return false;
        }
        return true;
      });
    });
    function row(r: Row, root: boolean) {
      const key = keyFor(r);
      const branch = () => !root && branches().has(key);
      const expandedRow = () => root ? open() : branch() && sections().includes(key);
      function toggleRow() {
        if (!root) {
          setSections(list => list.includes(key) ? list.filter(k => k !== key) : [...list, key]);
          return;
        }
        if (!term() && open()) setSections(list => list.filter(k => !k.startsWith(id + ":")));
        toggle(id);
      }
      const href = root && !r.start ? undefined : r.href;
      return (
        <BookOutlineRow heading={r} chapterId={root ? id : undefined} open={expandedRow()}
          disclosureLabel={root && c.firstSection != null ? "chapter " + id : branch() ? "section " + code(r).slice(1) : undefined}
          reserveDisclosure={!root && branches().size > 0}
          toggle={toggleRow}>
          <BookOutlineTitles english={r.title_en || (!r.title ? (root ? "Chapter" : "Passage") : "")} arabic={r.title}
            id={r.id} href={href} count={book.type === "hadith" ? r.count : undefined} only={outlineLanguage()} tools={() => headingTools(r)} />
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
          <For each={visible()}>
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
        <PageMetadata browserTitle={[book.name_en || book.shortName_en || book.alias, "Contents"]} coverBook={book} entity={bookEntity(book, "/" + book.alias)} title={[book.name_en, book.author_en].filter(Boolean).join(" | ")} path={"/" + book.alias}
          description={"Browse the table of contents for " + book.name_en + ", with chapter and section links to " + (book.type === "hadith" ? "Arabic hadith and English translations." : "the historical text and translations.")}
          modified={latestRevision([book.content_lastmod])} />
        <section ref={contents} class="col-lg">
          <BookContentsHeading book={book} title={book.name_en} arabic={book.name}
            indicator={<><BookSizeIndicator size={book.size} unit={book.type === "sirah" ? "passages" : "hadith"} />
              <Show when={book.type === "hadith" && book.alias !== "index"}><BookShuruh book={book} /></Show></>} />
          <BookDetails
            book={book}
            expanded={details()}
            onExpandedChange={setDetails}
            start={alternate() ? topicHref(book.alias, topics()[0].id) : chapters().find((chapter) => chapter.start)?.href}
          />
          <InlineFilter mobile {...chapterFilter} label="Filter chapter table" placeholder="Search chapters">
            <Show when={hasTabs()} fallback={<h2 class="ux-section-title">Chapters</h2>}>
              <BookContentsTabs id="hadith-toc-view-tabs" labels={{original: "Original", canonical: "Canonical"}}
                selected={view()} onSelect={key => {
                  if (key !== view()) navigate("/" + book.alias + (key === "canonical" ? "?view=canonical" : ""), {scroll: false});
                }} />
            </Show>
          </InlineFilter>
          <div role={hasTabs() ? "tabpanel" : undefined} id={"toc-view-" + view()}
            aria-labelledby={hasTabs() ? "toc-tab-" + view() : undefined}>
          <Show when={hasTabs()}><h2 class="ux-section-title">Chapters</h2></Show>
          <Show when={alternate() || bilingualOutline()}>
            <LanguageColumns label="Chapter title languages" controls={alternate() ? "canonical-toc" : "toc"} only={outlineLanguage()} onChange={setOutlineLanguage} />
          </Show>
          <Show when={alternate()}><CanonicalOutline alias={book.alias} topics={filteredTopics()} term={term()} only={outlineLanguage()}
            overrides={canonicalBranches()} onChange={setCanonicalBranches}/></Show>
          <Show when={!indexBook}><div hidden={alternate()}>
          <table id="toc" class="hadith-contents-table ux-toc-table">
            <colgroup><col class="toc-start-column" /><col class="toc-number-column" /><col /><col /></colgroup>
            <tbody>
              <IntroductionOutline base={"/" + book.alias} items={articles()} only={outlineLanguage()}
                open={isOpen("introduction")} toggle={() => toggle("introduction")} />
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
              !articles().length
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
          title="Book contents" filter={chapterFilter}>
          <Show when={alternate()}><For each={filteredTopics().filter(t => !t.parent)}>{t =>
            <a aria-current={active() === String(t.code) ? "location" : undefined} href={topicHref(book.alias,t.id)}>{t.code} {t.title_en}</a>}</For></Show>
          <Show when={!alternate()}>
            <IntroductionLink base={"/" + book.alias} items={articles()} active={active()} />
            <For each={chapters().filter(found)}>
              {(h) => (
                <a
                  data-index={Number(h.h1)}
                  aria-current={
                    active() === String(Number(h.h1)) ? "location" : undefined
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

import { volumeIcons } from "../../../../shared/volume-icons";
import { restrictedTranslation } from "../../../../shared/quran-translation";
import { onTranslationSession, signedInUser } from "../account/google-sign-in";
import { useReadingCatalog } from "../quran/reading-catalog";
import { Dynamic } from "solid-js/web";
import { readerHref } from "../../shared/reader-link";
import { bookPath } from "../../../../shared/book-path";
import { InlineText } from "../admin/inline-text";
import { readerResource } from "../admin/reader-refresh";
import { ContentEditor, editorEnabled } from "../admin/content-editor";
import { catalogEntity, quranWork } from "../../shared/structured-data";
import { PageMetadata } from "../../shared/page-metadata";
import { FeedbackMessage } from "../../shared/feedback-message";
import { BookSizeIndicator, bookSizeLabel } from "../reader/book-contents-heading";
import { BookPage } from "../reader/book-page";
import { FilterSearch, InlineFilter } from "../../shared/filter-search";
import { HomeArticleLink } from "./home-article-link";
import { BookBookmark } from "../account/location-bookmark";
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { activeCollection, catalogPath } from "./collections";
import { ReadingActions } from "../reader/reading-actions";
import { AyahDialog, ayahAudioUrl } from "../quran/ayah-study";
import { HadithCard } from "../hadith/hadith-card";
import { ReminderDetails } from "../hadith/hadith-details";
import {
  For,
  lazy,
  Suspense,
  Show,
  createMemo,
  createEffect,
  onMount,
  onCleanup,
  on,
  createResource,
  createSignal,
} from "solid-js";

import { json, type Row } from "../../shared/data";
import { Markdown } from "../../shared/text";
import { Icon } from "../../shared/icon";
import { BookDescription } from "./book-description";
import { LibrarySupport } from "./library-support";
import { createQuranToc, normalizeContentFilter, type TocView } from "../quran/quran-toc";
import "./mobile-home.css";

const HomeCommunity = lazy(() => import("./home-community"));

async function jsonGet(path: string) {
  if (path === "/library/hadith") {
    const [shelves, articles] = await Promise.all([json("/library/shelves"),
      json("/library/articles").catch(() => ({articles: [], articlesUnavailable: true}))]);
    return { ...shelves, ...articles };
  }
  return json(path);
}
function catalogRailName(book: Row): string {
  return book.railName || book.shortName_en || book.name_en || book.shortName || book.name || book.alias || "";
}
function volumePath(b: Row) {
  return b.href || bookPath(b.type, b.alias);
}
function volumeHref(book: Row) {
  return readerHref(volumePath(book));
}
function MushafRailGroups(p: { books: Row[] }) {
  const catalog = useReadingCatalog();
  const groups = createMemo(() => {
    const books = new Map(p.books.map(book => [book.alias, book]));
    return (catalog()?.regions ?? []).map(region => ({
      name: region.name,
      teachers: region.teachers.map(teacher => ({
        name: teacher.name,
        editions: teacher.readings.flatMap(reading => {
          const editions = reading.id === "hafs"
            ? [["uthmani", books.get("mushaf-uthmani")?.name_en], ["indo-pak", books.get("mushaf-indo-pak")?.name_en]]
            : [[reading.id, reading.name]];
          return editions.flatMap(([id, label]) => {
            const book = books.get("mushaf-" + id);
            return book ? [{ book, label }] : [];
          });
        }),
      })).filter(teacher => teacher.editions.length),
    })).filter(region => region.teachers.length);
  });
  return <For each={groups()}>{region => <section>
    <h3>{region.name}</h3>
    <For each={region.teachers}>{teacher => <ul aria-label={teacher.name}>
      <For each={teacher.editions}>{(edition, index) => <li>
        <Show when={index() === 0}><strong>{teacher.name}</strong>{" "}</Show>
        <a href={volumeHref(edition.book)}>{edition.label}</a>
      </li>}</For>
    </ul>}</For>
  </section>}</For>;
}

function AyahReminder(p: { item: Row }) {
  const [audio, setAudio] = createSignal("");
  const [error, setError] = createSignal("");
  const href = () => readerHref("/quran:" + p.item.num);
  async function play() {
    setError("");
    try { setAudio(await ayahAudioUrl(p.item.num)); }
    catch (e) { setError((e as Error).message); }
  }
  return <article class="p-3 border rounded">
    <a class="d-block arabic" dir="rtl" lang="ar" href={href()}><Markdown arabic text={p.item.body}/></a>
    <a href={href()}>Quran {p.item.num}</a>
    <Markdown text={p.item.body_en}/>
    <div class="ui-toolbar d-flex flex-wrap align-items-center">
      <button aria-label="Play selected ayah" onClick={play}>Play</button>
      <AyahDialog refNum={p.item.num} separateTriggers/>
      <a aria-label="Study selected ayah" href={href()}>Study</a>
    </div>
    <Show when={audio()}><audio controls autoplay src={audio()} /></Show>
    <Show when={error()}><p role="alert">{error()}</p></Show>
    <ReadingActions item={p.item} book={{alias:"quran",shortName_en:"Quran",shortName:"القرآن"}} />
  </article>;
}
export function Library(p: { quran?: boolean; catalog?: boolean }) {
  const loc = useLocation();
  const collection = () => activeCollection(loc.search);
  const [data, {refetch: reloadBooks}] = readerResource(
    () =>
      p.catalog
        ? catalogPath(collection()[0])
        : "/library/" + (p.quran ? "quran" : "hadith"),
    jsonGet,
  );
  onTranslationSession(() => {
    if (p.catalog ? collection()[0] === "translation" : p.quran) void reloadBooks();
  });
  const toc = createQuranToc(() => !!p.quran, undefined, new URLSearchParams(loc.search).get("toc"));
  // The HTML renderer waits for server resources. Load the rotating card once
  // the shelves are mounted so a cold card cannot hold the whole document.
  const [mounted, setMounted] = createSignal(false);
  onMount(() => setMounted(true));
  const [reminderResult, { refetch }] = createResource(
    () => mounted() && !p.quran && !p.catalog,
    async () => {
      try { return { item: await json("/library-reminder") }; }
      catch { return { error: "The reminder could not load." }; }
    },
  );
  const [returnedReminder, setReturnedReminder] = createSignal<Row>();
  const [returnedDetails, setReturnedDetails] = createSignal(false);
  const rem = () => returnedReminder() || reminderResult()?.item;
  const [tab, setTab] = createSignal(0),
    [filter, setFilter] = createSignal(""),
    [index, setIndex] = createSignal(0);
  // Recheck restored shelves and directory rows when account state changes.
  const visibleBooks = (rows: Row[]) => signedInUser() ? rows :
    rows.filter(book => !restrictedTranslation(book.alias || ""));
  const title = () =>
    p.catalog
      ? collection()[2]
      : p.quran
        ? "Quranic studies library"
        : "Hadith library";
  const heading = () => <h1 class="ux-page-title"><Show when={p.quran} fallback={title()}>
    <span class="home-wide-label">{title()}</span><span class="home-phone-label">Quran library</span>
  </Show></h1>;
  const shelves = createMemo<Row[]>(() => (data()?.shelves || []).map((shelf: Row) => ({
    ...shelf, books: visibleBooks(shelf.books),
  })));
  const selectedShelf = () => {
    if (p.catalog || p.quran || shelves()[tab()]?.books.length) return tab();
    return shelves().findIndex((s: Row) => s.books.length);
  };
  const books = createMemo<Row[]>(() => {
    const hadithHome = !p.quran && !p.catalog;
    const query = hadithHome ? normalizeContentFilter(filter()) : filter().trim().toLowerCase();
    if (!query) return shelves()[selectedShelf()]?.books || [];

    const matches = new Map<string, Row>();
    for (const shelf of shelves()) {
      for (const book of shelf.books) {
        const title = [book.alias, book.name, book.name_en, book.author].join(" ");
        const text = hadithHome ? normalizeContentFilter(book.searchText || title) : title.toLowerCase();
        if (text.includes(query)) matches.set(book.alias, book);
      }
    }
    const result = [...matches.values()];
    if (hadithHome) result.sort((a, b) => (a.name_en || a.alias).localeCompare(b.name_en || b.alias, "en"));
    return result;
  });
  const params = () => new URLSearchParams(loc.search);
  const [group, setGroup] = createSignal(params().get("group") || "");
  const [badge, setBadge] = createSignal(params().get("badge") || "");
  const [size, setSize] = createSignal("");
  const filtered = () => !!(filter() || group() || size() || badge());
  const [detail, setDetail] = createSignal<Row>();
  let details!: HTMLDialogElement;
  const groups = createMemo<Row[]>(() => (data()?.groups || []).map((group: Row) =>
    signedInUser() ? group : { ...group, aliases: group.aliases.filter((alias: string) => !restrictedTranslation(alias)) }
  ));
  const catalogBooks = createMemo(() => visibleBooks(data()?.books || []));
  const inlineBook = (b: Row) => b.type === "mushaf" || b.type === "dictionary";
  const editingBook = (b: Row) => inlineBook(b) && editorEnabled("book", b.id);
  const metadata = (b: Row, field: string, text: string, action?: string) =>
    <InlineText kind="book" id={b.id} field={field} action={action} label={action ? "Edit " + field : undefined}>{text}</InlineText>;
  const memberships = (book: Row) => groups().filter(g => g.aliases.includes(book.alias));
  const directory = createMemo(() => {
    const query = normalizeContentFilter(filter());
    return catalogBooks().filter(b => {
      const tags = memberships(b);
      return (!badge() || b.language === badge()) && (!size() || b.size === size())
        && (!group() || tags.some(g => g.id === group()))
        && (!query || normalizeContentFilter([b.name, b.name_en, b.alias, b.author, b.authorAr,
          b.fullAuthor, b.fullAuthorAr, b.title, b.title_en, b.shortName, b.shortName_en,
          b.description, b.deathLabel, b.publication, collection()[1], ...tags.map(g => g.label)].join(" ")).includes(query));
    }).sort((a, b) => (a.sortYear ?? Infinity) - (b.sortYear ?? Infinity));
  });
  const categories = createMemo(() => {
    const sections = [...groups(), { id: "", label: "Other books" }];
    return sections.map(g => ({ label: groups().length ? g.label : "",
      books: directory().filter(b => (memberships(b)[0]?.id || "") === g.id) })).filter(g => g.books.length);
  });
  const mushafCatalog = () => collection()[0] === "mushaf";
  const railGroups = createMemo(() => {
    if (mushafCatalog()) return [];
    const remainder = catalogBooks().filter(b => !memberships(b).length);
    const labels: Record<string,string> = { sharh: "Sharḥ Books", translation: "Translations", history: "History & Sirah" };
    const label = labels[collection()[0]] || collection()[2];
    const sections: Row[] = [...groups(), { label: (groups().length ? "Other " : "") + label, aliases: remainder.map(b => b.alias) }];
    return sections.map(g => ({ label: g.label, description: g.description, books: catalogBooks().filter(b => g.aliases.includes(b.alias))
      .sort((a,b) => catalogRailName(a).localeCompare(catalogRailName(b), "en", { sensitivity: "base", numeric: true })) })).filter(g => g.books.length);
  });
  const catalogFilter = {
    label: "Search books in this collection", clearLabel: "Clear book filter", placeholder: "Filter books",
    get value() { return filter(); }, onChange: setFilter,
  };
  const navigate = useNavigate();
  function applyCatalogFacet(event: MouseEvent, nextGroup = "", nextBadge = "", query = filter()) {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const search = "?" + collection()[0] + (nextGroup ? "&group=" + encodeURIComponent(nextGroup) : "")
      + (nextBadge ? "&badge=" + encodeURIComponent(nextBadge) : "");
    details.close();
    if (search === loc.search) {
      setGroup(nextGroup); setBadge(nextBadge); setFilter(query); setSize("");
      return;
    }
    navigate("/books" + search, { scroll: false, state: { bookCatalog: {
      search, group: nextGroup, badge: nextBadge, size: "", filter: query, index: 0
    } } });
  }
  if (p.catalog) {
    const restoreFilters = () => {
      const saved = history.state?.bookCatalog?.search === loc.search
        ? history.state.bookCatalog : (loc.state as { bookCatalog?: Row } | null)?.bookCatalog;
      const sameEntry = saved?.search === loc.search;
      setGroup(sameEntry ? saved.group : params().get("group") || "");
      setBadge(sameEntry ? saved.badge : params().get("badge") || "");
      setSize(sameEntry ? saved.size : "");
      setFilter(sameEntry ? saved.filter : "");
      setIndex(sameEntry ? saved.index : 0);
      queueMicrotask(() => slide(index()));
    };
    onMount(restoreFilters);
    createEffect(on(() => loc.search, () => queueMicrotask(restoreFilters), { defer: true }));
    const save = () => history.replaceState({ ...history.state, bookCatalog: {
      search: loc.search, group: group(), badge: badge(), size: size(), filter: filter(), index: index()
    } }, "");
    useBeforeLeave(save);
    onMount(() => {
      window.addEventListener("pagehide", save);
      onCleanup(() => window.removeEventListener("pagehide", save));
    });
  }
  const deck = () => !normalizeContentFilter(filter()) && selectedShelf() >= 0 && selectedShelf() !== 2;
  let track: HTMLElement | undefined;
  let shelf: HTMLElement | undefined;
  function slide(n: number) {
    if (!track) return;
    const to = Math.max(0, Math.min(n, books().length - 1));
    setIndex(to);
    const card = track.children[to] as HTMLElement;
    if (card)
      track.scrollTo({
        left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2,
        behavior: "instant",
      });
  }
  function choose(i: number) {
    setTab(i);
    setSearchOpen(false);
    setFilter("");
    setIndex(0);
    queueMicrotask(() => slide(0));
  }
  if (!p.catalog) {
    const historyKey = p.quran ? "quranLibrary" : "hadithLibrary";
    type LibraryView = { shelf: number; filter: string; index: number; toc: TocView; scroll: number; rail: number; reminder?: Row; detailsOpen?: boolean };
    let entryUrl: string;
    let depth: number;
    let active = false;
    const [restore, setRestore] = createSignal<LibraryView>();
    const rail = () => document.querySelector<HTMLElement>("[data-toc-heading-rail] nav");
    function save() {
      if (!active || location.href !== entryUrl || history.state?._depth !== depth) return;
      const view: LibraryView = { shelf: tab(), filter: filter(), index: index(), toc: toc.view(),
        scroll: window.scrollY, rail: rail()?.scrollTop || 0,
        ...(!p.quran && { reminder: rem(), detailsOpen: document.querySelector<HTMLDetailsElement>(".reminder-details")?.open }) };
      history.replaceState({ ...history.state, [historyKey]: view }, "");
    }
    createEffect(on(toc.isFiltered, (filtered, wasFiltered) => {
      if (wasFiltered && !filtered && deck()) queueMicrotask(() => slide(index()));
    }, { defer: true }));
    useBeforeLeave(save);
    onMount(() => {
      entryUrl = new URL(loc.pathname + loc.search + loc.hash, location.origin).href;
      function bindEntry() {
        if (location.href !== entryUrl) return;
        depth = history.state?._depth;
        const previous = history.state?.[historyKey] as LibraryView | undefined;
        if (previous) {
          setReturnedReminder(previous.reminder);
          setReturnedDetails(!!previous.detailsOpen);
          setTab(previous.shelf);
          setFilter(previous.filter);
          setIndex(previous.index);
          toc.restore(previous.toc);
          setRestore(previous);
        } else active = true;
      }
      // The router mounts an in-app destination before pushing its history entry.
      let frame = 0;
      if (location.href === entryUrl) bindEntry();
      else frame = requestAnimationFrame(bindEntry);
      window.addEventListener("pagehide", save);
      document.addEventListener("scrollend", save, true);
      onCleanup(() => {
        cancelAnimationFrame(frame);
        window.removeEventListener("pagehide", save);
        document.removeEventListener("scrollend", save, true);
      });
    });
    createEffect(() => {
      const previous = restore();
      if (!previous || !data() || (p.quran && !toc.ready())) return;
      const frame = requestAnimationFrame(() => {
        if (deck() && !toc.isFiltered()) slide(previous.index);
        rail()?.scrollTo({ top: previous.rail, behavior: "instant" });
        window.scrollTo({ top: previous.scroll, behavior: "instant" });
        active = true;
        setRestore(undefined);
      });
      onCleanup(() => cancelAnimationFrame(frame));
    });
    createEffect(() => {
      // Store changes even when the user leaves with the browser's Back or Forward button.
      tab(); filter(); index(); toc.view();
      save();
    });
  }
  // Mount once on small screens so rotating the phone keeps an open draft.
  const [showCommunity, setShowCommunity] = createSignal(false);
  const [searchOpen, setSearchOpen] = createSignal(false);
  let searchInput: HTMLInputElement | undefined;
  onMount(() => {
    if (p.catalog) return;
    const phone = matchMedia("(max-width: 700px)");
    const enable = () => setShowCommunity(true);
    if (phone.matches) enable();
    else {
      phone.addEventListener("change", enable, { once: true });
      onCleanup(() => phone.removeEventListener("change", enable));
    }
  });
  const shelfControls = () => <>
            <div class="library-shelf-tabs" role="group" aria-label="Book collections">
              <For each={shelves()}>
                {(s, i) => (
                  <button
                    hidden={!s.books.length}
                    aria-pressed={i() === selectedShelf() && (p.quran || !normalizeContentFilter(filter()))}
                    onClick={() => choose(i())}
                  >
                    {s.label}
                  </button>
                )}
              </For>
              <Show when={!p.catalog}>
                <button class="home-book-search" aria-label="Toggle book search"
                  aria-expanded={searchOpen() || !!filter()}
                  onClick={() => {
                    setSearchOpen(!searchOpen() || !!filter());
                    if (searchOpen()) searchInput?.focus();
                  }}><Icon name="funnel" /></button>
              </Show>
            </div>
            <FilterSearch inputRef={el => searchInput = el} class={"library-shelf-tools" + (searchOpen() || filter() ? " is-open" : "")} inputClass="library-shelf-filter"
              label="Search books" clearLabel="Clear book search" placeholder="Search books"
              value={filter()} onChange={value => {
                setFilter(value);
                if (!normalizeContentFilter(value)) queueMicrotask(() => slide(index()));
              }} />
  </>;
  return (
    <BookPage layout={p.quran ? "quranContents" : p.catalog ? "contents" : "libraryHome"}
      class={p.catalog ? "book-catalog" : "library-homepage"}>
      <Show when={!p.catalog}><LibrarySupport shelf={() => shelf} /></Show>
      <PageMetadata title={p.catalog ? "Hadith Unlocked | " + title() : p.quran ? "Quran Unlocked | Read the Quran and tafsir" : "Hadith Unlocked | Search the hadith collections"}
        pageType={p.catalog || !p.quran ? "CollectionPage" : undefined}
        entity={p.catalog ? catalogEntity("/books?" + collection()[0], catalogBooks()) : p.quran ? quranWork : undefined}
        path={p.catalog ? "/books?" + collection()[0] : undefined}
        description={p.catalog ? collection()[3] : p.quran
          ? "Browse the Quran table of contents by surah and passage, with Arabic text, English translation, and tafsir."
          : "Search and study hadith collections with Arabic text, English translations, references, chapter headings, and related narrations."} />
      <section class="library-shelf-column" classList={{"col-lg": p.quran || p.catalog}}>
        <Show when={!p.catalog}>
          <div class="home-community-slot">
            <Show when={showCommunity()}><Suspense><HomeCommunity quran={!!p.quran} shelves={data()?.shelves} /></Suspense></Show>
          </div>
        </Show>
        <div class={p.quran ? "quran-library-header" : p.catalog ? "ux-page-heading" : "home-library-heading"}>
          {p.catalog ? <InlineFilter mobile {...catalogFilter}>{heading()}</InlineFilter> : heading()}
          <a
            hidden={p.catalog}
            class="ux-primary-action"
            href={p.quran ? "/quran/1/1" : "/books?hadith"}
          >
            <Show when={p.quran} fallback={<><span class="home-wide-label">Browse full catalog</span><span class="home-phone-label">Full catalog</span> <Icon name="arrow-right" /></>}>
              Start reading <span class="home-phone-label"><Icon name="arrow-right" /></span>
            </Show>
          </a>
          <Show when={p.quran}>{shelfControls()}</Show>
        </div>
        <section
          hidden={(p.catalog && (filtered() || !books().length)) || (p.quran && toc.isFiltered())}
          class="library-shelf" ref={shelf}
          data-deck={deck() ? "" : undefined}
          data-layout={deck() ? "covers" : "directory"}
        >
          <Show when={p.catalog}><h2 class="ux-section-title">Highlighted books</h2></Show>
          <div class="library-shelf-toolbar" hidden={p.catalog || p.quran}>
            <Show when={!p.quran}>{shelfControls()}</Show>
          </div>
          <nav
            class="library-volumes"
            ref={track}
            aria-label="Book shelf"
            onKeyDown={e => {
              if (!deck() || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
              e.preventDefault();
              e.stopPropagation();
              const next = e.key === "Home" ? 0 : e.key === "End" ? books().length - 1 : index() + (e.key === "ArrowRight" ? 1 : -1);
              slide(next);
              (track?.children[index()] as HTMLElement)?.focus({preventScroll:true});
            }}
            on:scroll={e => {
              const shelf = e.currentTarget;
              if (!deck() || !shelf.clientWidth || !shelf.children.length) return;
              // Equal-width snap slots stay in place as their covers tilt and grow.
              const first = shelf.children[0] as HTMLElement;
              const center = shelf.scrollLeft + shelf.clientWidth / 2;
              const firstCenter = first.offsetLeft + first.offsetWidth / 2;
              const second = shelf.children[1] as HTMLElement | undefined;
              const step = second ? second.offsetLeft - first.offsetLeft : first.offsetWidth;
              if (step > 0) setIndex(Math.max(0, Math.min(shelf.children.length - 1, Math.round((center - firstCenter) / step))));
            }}
          >
            <For each={books()}>
              {(b, i) => (
                <a
                  class="library-volume"
                  href={volumeHref(b)}
                  tabIndex={deck() && i() !== index() ? -1 : undefined}
                  data-position={
                    !deck() ? undefined :
                    i() === index()
                      ? "center"
                      : i() < index()
                        ? "before"
                        : "after"
                  }
                  onClick={(e) => {
                    if (deck() && index() !== i() && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                      e.preventDefault();
                      slide(i());
                      e.currentTarget.focus({preventScroll:true});
                    }
                  }}
                >
                  <span class="library-book-content">
                    <span class="library-book-cover">
                      <Icon name={volumeIcons[b.type] || "book"} />
                    </span>
                    <span class="library-book-title">{b.name_en || b.alias}
                      <Show when={!p.quran && !p.catalog}><BookSizeIndicator size={b.size} unit="hadith" /></Show>
                    </span>
                    <Show when={b.name}><span class="library-book-title-arabic" lang="ar" dir="rtl">
                      {b.name}
                    </span></Show>
                    <span class="library-book-author">{b.author}</span>
                  </span>
                </a>
              )}
            </For>
          </nav>
          <Show when={deck() && books().length}>
            <div class="library-deck-controls">
              <button
                aria-label="Previous book"
                disabled={!index()}
                onClick={() => slide(index() - 1)}
              >
                <Icon name="chevron-left" />
              </button>
              <span role="status">
                {index() + 1} / {books().length}
              </span>
              <button
                aria-label="Next book"
                disabled={index() >= books().length - 1}
                onClick={() => slide(index() + 1)}
              >
                <Icon name="chevron-right" />
              </button>
            </div>
          </Show>
          <span class="visually-hidden" aria-live="polite">{books().length} {books().length === 1 ? "book" : "books"}</span>
          <Show when={!books().length && (filter() || (!p.quran && !p.catalog && data()))}>
            No books match your search.
          </Show>
        </section>
        <Show when={p.quran}>
          <toc.Contents />
        </Show>
        <Show when={p.catalog}>
          <Show when={group()}>
            <button class="ux-pill" onClick={e => applyCatalogFacet(e, "", badge())}>
              {groups().find((g: Row) => g.id === group())?.label} <Icon name="x-lg" />
            </button>
          </Show>
          <Show when={badge()}>
            <button class="ux-pill" onClick={e => applyCatalogFacet(e, group())}>{badge()} <Icon name="x-lg" /></button>
          </Show>
          <Show when={size()}>
            <button class="ux-pill" onClick={() => setSize("")}>{size()} <Icon name="x-lg" /></button>
          </Show>
          <div class="catalog-rows">
            <For each={categories()} fallback={<p role="status">No books match your search.</p>}>{section =>
              <section class="book-catalog-category">
                <Show when={section.label}><h2 class="ux-section-title">{section.label}</h2></Show>
                <div class="book-catalog-grid"><For each={section.books}>{b =>
                  <article class="book-catalog-entry">
                    <Show when={!inlineBook(b)}><ContentEditor kind="book" id={b.id} label={"book metadata for " + b.name_en}/></Show>
                    <Dynamic component={editingBook(b) ? "div" : "a"} class="library-volume" href={editingBook(b) ? undefined : volumeHref(b)}>
                      <span class="library-book-cover"><Icon name={volumeIcons[b.type] || "book"}/></span>
                      <span class="library-book-title">{inlineBook(b) ? metadata(b, "name_en", b.name_en) : b.name_en}
                        <BookSizeIndicator size={b.size} unit="book" />
                      </span>
                      <span class="library-book-title-arabic" lang="ar" dir="rtl">{inlineBook(b) ? metadata(b, "name", b.name) : b.name}</span>
                      <span class="library-book-author"><Show when={editingBook(b)} fallback={b.author}><a href={volumeHref(b)}>{b.author}</a></Show>
                        <span class="book-catalog-dates">{[b.type === "trans" && b.publishedYear && "Pub. " + b.publishedYear, b.deathLabel].filter(Boolean).join(" · ")}</span>
                      </span>
                    </Dynamic>
                    <button class="book-catalog-info" aria-haspopup="dialog" aria-label={"Book details: " + b.name_en}
                      onClick={() => { setDetail(b); details.showModal(); }}><Icon name="info-circle" /></button>
                  </article>
                }</For></div>
              </section>
            }</For>
          </div>
          <dialog class="book-catalog-dialog" ref={details} aria-labelledby="book-catalog-detail-title" onClick={e => {
            if (e.target === details) details.close();
          }}>
            <Show when={detail()}>{b => <>
              <header><h2 id="book-catalog-detail-title">{metadata(b(),"name_en",b().name_en)}</h2><span lang="ar" dir="rtl">{metadata(b(),"name",b().name)}</span>
                <button class="book-catalog-info" aria-label="Close" onClick={() => details.close()}><Icon name="x-lg"/></button>
              </header>
              <div class="book-catalog-detail-body">
                <div class="book-catalog-pills">
                  <a class="ux-pill" href={"/books?" + collection()[0]} onClick={e => applyCatalogFacet(e, "", "", "")}>{collection()[1]}</a>
                  <a class="ux-pill" href={"/books?" + collection()[0] + "&badge=" + b().language} onClick={e => applyCatalogFacet(e, "", b().language)}>{b().language.toUpperCase()}</a>
                  <For each={memberships(b())}>{g =>
                    <a class="ux-pill" href={"/books?" + collection()[0] + "&group=" + encodeURIComponent(g.id)} onClick={e => applyCatalogFacet(e, g.id)}>{g.label}</a>
                  }</For>
                  <Show when={bookSizeLabel(b().size, "book")}><button class="ux-pill" onClick={() => { setSize(b().size); details.close(); }}>{bookSizeLabel(b().size, "book")}</button></Show>
                </div>
                <div>{metadata(b(),"title_en",b().title_en)}</div><div lang="ar" dir="rtl">{metadata(b(),"title",b().title)}</div>
                <div>{metadata(b(),"author_en",b().fullAuthor || b().author)} {metadata(b(),"death",b().deathLabel,"book.death")}</div>
                <div lang="ar" dir="rtl">{metadata(b(),"author",b().fullAuthorAr || b().authorAr)}</div>
                <Show when={b().publication}><p>{b().publication}</p></Show>
                <BookDescription book={b()}/>
              </div>
              <footer><BookBookmark book={b()} href={volumePath(b())} /><a class="ux-primary-action" href={volumeHref(b())}>Open book</a></footer>
            </>}</Show>
          </dialog>
        </Show>
      </section>
      <Show when={p.quran}>
        <toc.Rail />
      </Show>
      <Show when={p.catalog}>
        <BookHeadingRail class="book-catalog-rail col-lg-3 d-none d-lg-flex" label={mushafCatalog() ? "Reciters by region" : "Books by group"} listClass="book-heading-list" followCurrent={false} contents
          title={mushafCatalog() ? "Reciters by region" : "Book groups"} filter={catalogFilter}>
          <Show when={mushafCatalog()}><MushafRailGroups books={directory()}/></Show>
          <For each={railGroups()}>{g => <section>
            <h3>{g.label}</h3><Show when={g.description}><p>{g.description}</p></Show>
            <ul><For each={g.books}>{b => <li><a href={volumeHref(b)}>{catalogRailName(b)}</a></li>}</For></ul>
          </section>}</For>
        </BookHeadingRail>
      </Show>
      <Show when={!p.quran && !p.catalog}>
        <div class="home-reading-layout">
          <div>
            <Suspense fallback={<p role="status">Loading reminder…</p>}>
            <Show when={reminderResult()?.error}><FeedbackMessage error message="The reminder could not load." retry={() => refetch()} retryLabel="Try again" /></Show>
            <Show when={rem()} keyed>
              {reading => <>
                <header class="home-reading-heading">
                  <h2>{reading.remark === 2 ? "Ayah" : "Hadith"} Reminder</h2>
                  <a href="/" aria-label="Show another reminder" onClick={e => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    setReturnedReminder(undefined);
                    setReturnedDetails(false);
                    void refetch();
                  }}><Icon name="arrow-clockwise" /> Another reminder</a>
                </header>
                <Show when={reading.remark === 2} fallback={
                  <>
                    <HadithCard reminder book={{alias: reading.alias, name: reading.name, name_en: reading.name_en, shortName: reading.shortName, shortName_en: reading.bookName}} item={reading} context={reading.context} />
                    <ReminderDetails item={reading} initiallyOpen={returnedDetails()} />
                  </>
                }>
                  <AyahReminder item={reading} />
                </Show>
              </>}
            </Show>
            </Suspense>
          </div>
          <aside class="home-articles-rail">
            <h2 class="ux-rail-title">From the community</h2>
            <div class="home-articles-scroll">
            <Show when={data()?.articlesUnavailable}><p role="status">Articles could not load.</p></Show>
            <nav class="home-articles-list" aria-label="Latest articles and blog posts">
            <For each={data()?.articles}>
              {(r) => (
                <HomeArticleLink article={r}/>
              )}
            </For></nav>
            <a class="home-community-explore" href="/community"><Icon name="people" /> <strong>Explore the community</strong> <Icon name="arrow-right" /></a></div>
          </aside>
        </div>
      </Show>
    </BookPage>
  );
}

import { BookBookmark } from "../account/location-bookmark";
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { activeCollection } from "./collections";
import { ReadingActions } from "../reader/reading-actions";
import { AyahDialog, ayahAudioUrl } from "../quran/ayah-study";
import { HadithCard } from "../hadith/hadith-card";
import { ReminderDetails } from "../hadith/hadith-details";
import {
  For,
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
import { Title } from "@solidjs/meta";
import { json, type Row } from "../../shared/data";
import { Markdown } from "../../shared/text";
import { Icon } from "../../shell/unlocked-shell";
import { LibrarySupport } from "./library-support";
import { createQuranToc, normalizeContentFilter, type TocView } from "../quran/quran-toc";
function jsonGet(path: string) {
  return json(path);
}
const bookSizes: Record<string, string> = { sm: "Small hadith", md: "Medium hadith", lg: "Large hadith" };
const volumeIcons: Record<string, string> = { sharh: "book", mushaf: "book", trans: "translate", tafsir: "tafsir", hadith: "book", history: "clock-history", sirah: "clock-history" };
function catalogRailName(book: Row): string {
  return book.railName || book.shortName_en || book.name_en || book.shortName || book.name || book.alias || "";
}
function href(b: Row) {
  if (b.href) return b.href;
  return (
    (b.type === "tafsir"
      ? "/quran/tafsir/"
      : b.type === "trans"
        ? "/quran/"
        : "/") +
    (b.type === "tafsir"
      ? b.alias.replace(/^((en|ar)-)?(tafsir-)?/, "")
      : b.alias)
  );
}
function AyahReminder(p: { item: Row }) {
  const [audio, setAudio] = createSignal("");
  const [error, setError] = createSignal("");
  const href = () => "/quran:" + p.item.num;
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
  const [data] = createResource(
    () =>
      p.catalog
        ? "/catalog/" + collection()[0] + (collection()[0] === "mushaf" ? "?v=3" : "?v=2")
        : "/library/" + (p.quran ? "quran" : "hadith"),
    jsonGet,
  );
  const toc = createQuranToc(() => !!p.quran);
  const [reminderResult, { refetch }] = createResource(
    () => !p.quran && !p.catalog,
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
  const title = () =>
      p.catalog
        ? collection()[2]
        : p.quran
          ? "Quran contents"
          : "Hadith library",
    shelves = () => data()?.shelves || [];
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
  const groups = (): Row[] => data()?.groups || [];
  const catalogBooks = (): Row[] => data()?.books || [];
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
  const railGroups = createMemo(() => {
    const remainder = catalogBooks().filter(b => !memberships(b).length);
    const labels: Record<string,string> = { mushaf: "Mushaf Editions", sharh: "Sharḥ Books", translation: "Translations", history: "History & Sirah" };
    const label = labels[collection()[0]] || collection()[2];
    const sections: Row[] = [...groups(), { label: (groups().length ? "Other " : "") + label, aliases: remainder.map(b => b.alias) }];
    return sections.map(g => ({ label: g.label, description: g.description, books: catalogBooks().filter(b => g.aliases.includes(b.alias))
      .sort((a,b) => catalogRailName(a).localeCompare(catalogRailName(b), "en", { sensitivity: "base", numeric: true })) })).filter(g => g.books.length);
  });
  const catalogFilter = () => (
    <div class="ux-rail-search book-contents-search" role="search">
      <Icon name="funnel" />
      <input type="search" aria-label="Search books in this collection" placeholder="Search books" dir="auto"
        value={filter()} onInput={e => setFilter(e.currentTarget.value)} />
      <button aria-label="Clear book filter" onClick={e => {
        setFilter(""); e.currentTarget.parentElement?.querySelector("input")?.focus();
      }}><Icon name="x-lg" /></button>
    </div>
  );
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
            </div>
            <label class="library-shelf-tools ux-rail-search">
              <Icon name="funnel" />
              <input
                type="search" class="library-shelf-filter"
                aria-label="Search books"
                placeholder="Search books"
                value={filter()}
                onInput={(e) => {
                  setFilter(e.currentTarget.value);
                  if (!normalizeContentFilter(filter())) queueMicrotask(() => slide(index()));
                }}
              />
              <button type="button" aria-label="Clear book search" onClick={e => {
                setFilter("");
                e.currentTarget.parentElement?.querySelector("input")?.focus();
                queueMicrotask(() => slide(index()));
              }}><Icon name="x-lg" /></button>
            </label>
  </>;
  return (
    <main class={
      p.quran
        ? "quran-library ux-system row g-0 ux-book-toc container-fluid"
        : p.catalog ? "book-catalog passage-layout row g-0 hadith-contents-layout ux-system ux-book-toc" : "home-library ux-system"
    }>
      <Show when={!p.catalog}><LibrarySupport /></Show>
      <Title>{title()} · IslamDB</Title>
      <section class="library-shelf-column" classList={{"col-lg": p.quran || p.catalog}}>
        <Show when={p.catalog}><div class="d-lg-none">{catalogFilter()}</div></Show>
        <div class={p.quran ? "quran-library-header" : p.catalog ? "ux-page-heading" : "home-library-heading"}>
          <h1 class="ux-page-title">{title()}</h1>
          <a
            hidden={p.catalog}
            class="ux-primary-action"
            href={p.quran ? "/quran/1/1" : "/books?hadith"}
          >
            {p.quran ? "Start reading" : "Browse full catalog"}{" "}
            {!p.quran && <Icon name="arrow-right" />}
          </a>
          <Show when={p.quran}>{shelfControls()}</Show>
        </div>
        <section
          hidden={(p.catalog && (filtered() || !books().length)) || (p.quran && toc.isFiltered())}
          class="library-shelf"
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
                  href={href(b)}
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
                      <Show when={!p.quran && !p.catalog && bookSizes[b.size]}>
                        <span class={"hadith-size-indicator hadith-size-indicator-" + b.size} role="img" aria-label={bookSizes[b.size]} />
                      </Show>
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
              {data()?.groups?.find((g: Row) => g.id === group())?.label} <Icon name="x-lg" />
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
                    <a class="library-volume" href={href(b)}>
                      <span class="library-book-cover"><Icon name={volumeIcons[b.type] || "book"}/></span>
                      <span class="library-book-title">{b.name_en}
                        <Show when={bookSizes[b.size]}><span class={"hadith-size-indicator hadith-size-indicator-" + b.size} role="img" aria-label={bookSizes[b.size].replace("hadith", "book")} /></Show>
                      </span>
                      <span class="library-book-title-arabic" lang="ar" dir="rtl">{b.name}</span>
                      <span class="library-book-author">{b.author}
                        <span class="book-catalog-dates">{[b.type === "trans" && b.publishedYear && "Pub. " + b.publishedYear, b.deathLabel].filter(Boolean).join(" · ")}</span>
                      </span>
                    </a>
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
              <header><h2 id="book-catalog-detail-title">{b().name_en}</h2><span lang="ar" dir="rtl">{b().name}</span>
                <button class="book-catalog-info" aria-label="Close" onClick={() => details.close()}><Icon name="x-lg"/></button>
              </header>
              <div class="book-catalog-detail-body">
                <div class="book-catalog-pills">
                  <a class="ux-pill" href={"/books?" + collection()[0]} onClick={e => applyCatalogFacet(e, "", "", "")}>{collection()[1]}</a>
                  <a class="ux-pill" href={"/books?" + collection()[0] + "&badge=" + b().language} onClick={e => applyCatalogFacet(e, "", b().language)}>{b().language.toUpperCase()}</a>
                  <For each={memberships(b())}>{g =>
                    <a class="ux-pill" href={"/books?" + collection()[0] + "&group=" + encodeURIComponent(g.id)} onClick={e => applyCatalogFacet(e, g.id)}>{g.label}</a>
                  }</For>
                  <Show when={bookSizes[b().size]}><button class="ux-pill" onClick={() => { setSize(b().size); details.close(); }}>{bookSizes[b().size].replace("hadith", "book")}</button></Show>
                </div>
                <div>{b().title_en}</div><div lang="ar" dir="rtl">{b().title}</div>
                <div>{[b().fullAuthor || b().author, b().deathLabel].filter(Boolean).join(" · ")}</div>
                <div lang="ar" dir="rtl">{b().fullAuthorAr || b().authorAr}</div>
                <Show when={b().publication}><p>{b().publication}</p></Show>
                <Show when={b().description}><Markdown text={b().description}/></Show>
              </div>
              <footer><BookBookmark book={b()} href={href(b())} /><a class="ux-primary-action" href={href(b())}>Open book</a></footer>
            </>}</Show>
          </dialog>
        </Show>
      </section>
      <Show when={p.quran}>
        <toc.Rail />
      </Show>
      <Show when={p.catalog}>
        <BookHeadingRail class="book-catalog-rail col-lg-3 d-none d-lg-flex" label="Books by group" contents
          header={<><h2 class="ux-rail-title">Book groups</h2>{catalogFilter()}</>}>
          <For each={railGroups()}>{g => <section>
            <h3>{g.label}</h3><Show when={g.description}><p>{g.description}</p></Show>
            <ul><For each={g.books}>{b => <li><a href={href(b)}>{catalogRailName(b)}</a></li>}</For></ul>
          </section>}</For>
        </BookHeadingRail>
      </Show>
      <Show when={!p.quran && !p.catalog}>
        <div class="home-reading-layout">
          <div>
            <Suspense fallback={<p role="status">Loading reminder…</p>}>
            <Show when={reminderResult()?.error}><p role="alert">The reminder could not load. <button class="btn btn-link" onClick={() => refetch()}>Try again</button></p></Show>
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
                    <HadithCard reminder book={{alias: reading.alias, shortName: reading.shortName, shortName_en: reading.bookName}} item={reading} context={reading.context} />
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
            <div class="home-articles-heading"><h2>From the community</h2></div>
            <div class="home-articles-scroll">
            <Show when={data()?.articlesUnavailable}><p role="status">Articles could not load.</p></Show>
            <nav class="home-articles-list" aria-label="Latest articles and blog posts">
            <For each={data()?.articles}>
              {(r) => (
                <a class="home-article" href={r.url}>
                  <img
                    class="home-article-thumbnail" width="52" height="52" loading="lazy"
                    src={r.coverUrl?.replace(
                      /^\/community\/media\//,
                      "/api/v1/community/media/",
                    )}
                    alt=""
                  />
                  <span class="home-article-copy">
                    <span class="home-article-title" dir="auto" title={r.title}>{r.title}</span>
                    <Show when={r.category || r.authorHandle}><span class="home-article-meta">
                      <Show when={r.category}><span class="ux-pill">{r.category}</span></Show>
                      <Show when={r.authorHandle}><span class="home-article-author">@{r.authorHandle}</span></Show>
                    </span></Show>
                  </span>
                </a>
              )}
            </For></nav>
            <a class="home-community-explore" href="/community"><Icon name="people" /> <strong>Explore the community</strong> <Icon name="arrow-right" /></a></div>
          </aside>
        </div>
      </Show>
    </main>
  );
}

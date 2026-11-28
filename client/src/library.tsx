import { useBeforeLeave, useLocation } from "@solidjs/router";
import { activeCollection } from "./collections";
import { HadithCard } from "./hadith-pages";
import {
  For,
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
import { json, type Row } from "./data";
import { Markdown } from "./text";
import { Icon } from "./unlocked-shell";
import { LibrarySupport } from "./library-support";
import { createQuranToc, type TocView } from "./quran-toc";
function jsonGet(path: string) {
  return json(path);
}
const volumeIcons: Record<string, string> = { trans: "translate", tafsir: "tafsir", hadith: "hadith" };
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
export function Library(p: { quran?: boolean; catalog?: boolean }) {
  const loc = useLocation();
  const collection = () => activeCollection(loc.search);
  const [data] = createResource(
    () =>
      p.catalog
        ? "/catalog/" + collection()[0]
        : "/library/" + (p.quran ? "quran" : "hadith"),
    jsonGet,
  );
  const toc = createQuranToc(() => !!p.quran);
  const [rem, { refetch }] = createResource(
    () => !p.quran && !p.catalog,
    () => json("/library-reminder"),
  );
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
  const books = createMemo<Row[]>(() => {
    const q = filter().trim().toLowerCase();
    return q
      ? shelves()
          .flatMap((s: Row) => s.books)
          .filter((b: Row) =>
            [b.alias, b.name, b.name_en, b.author]
              .join(" ")
              .toLowerCase()
              .includes(q),
          )
          .filter(
            (b: Row, i: number, all: Row[]) =>
              all.findIndex((x) => x.alias === b.alias) === i,
          )
      : shelves()[tab()]?.books || [];
  });
  const params = () => new URLSearchParams(loc.search);
  const [group, setGroup] = createSignal(params().get("group") || "");
  const [badge, setBadge] = createSignal(params().get("badge") || "");
  const [size, setSize] = createSignal("");
  const filtered = () => !!(filter() || group() || size() || badge());
  const [detail, setDetail] = createSignal<Row>();
  let details!: HTMLDialogElement;
  const directory = () =>
    (data()?.books || []).filter(
      (b: Row) =>
        (!badge() || b.language === badge()) &&
        (!size() || b.size === size()) &&
        (!group() ||
          data()
            ?.groups?.find((g: Row) => g.id === group())
            ?.aliases.includes(b.alias)) &&
        [
          b.name,
          b.name_en,
          b.alias,
          b.author,
          b.authorAr,
          b.title,
          b.title_en,
          b.shortName,
          b.shortName_en,
          b.description,
          b.deathLabel,
          b.publication,
          ...(data()?.groups || [])
            .filter((g: Row) => g.aliases.includes(b.alias))
            .map((g: Row) => g.label),
        ]
          .join(" ")
          .toLowerCase()
          .includes(filter().trim().toLowerCase()),
    );
  const catalogFilter = () => (
    <input
      type="search"
      aria-label="Search books in this collection"
      placeholder="Search books"
      value={filter()}
      onInput={(e) => setFilter(e.currentTarget.value)}
    />
  );
  if (p.catalog) createEffect(
    on(
      collection,
      () => {
        setGroup(params().get("group") || "");
        setBadge(params().get("badge") || "");
        setSize("");
        setFilter("");
        setIndex(0);
        if (track) slide(0, false);
      },
      { defer: true },
    ),
  );
  const deck = () => !filter() && tab() !== 2;
  let track: HTMLElement | undefined;
  function slide(n: number, smooth = true) {
    if (!track) return;
    const to = Math.max(0, Math.min(n, books().length - 1));
    setIndex(to);
    const card = track.children[to] as HTMLElement;
    if (card)
      track.scrollTo({
        left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2,
        behavior: smooth ? "smooth" : "instant",
      });
  }
  function choose(i: number) {
    setTab(i);
    setFilter("");
    setIndex(0);
    queueMicrotask(() => slide(0, false));
  }
  if (p.quran) {
    type LibraryView = { shelf: number; filter: string; index: number; toc: TocView; scroll: number; rail: number };
    let entryUrl: string;
    let depth: number;
    let active = false;
    const [restore, setRestore] = createSignal<LibraryView>();
    const rail = () => document.querySelector<HTMLElement>("[data-toc-heading-rail] nav");
    function save() {
      if (!active || location.href !== entryUrl || history.state?._depth !== depth) return;
      const view: LibraryView = { shelf: tab(), filter: filter(), index: index(), toc: toc.view(),
        scroll: window.scrollY, rail: rail()?.scrollTop || 0 };
      history.replaceState({ ...history.state, quranLibrary: view }, "");
    }
    createEffect(on(toc.isFiltered, (filtered, wasFiltered) => {
      if (wasFiltered && !filtered && deck()) queueMicrotask(() => slide(index(), false));
    }, { defer: true }));
    useBeforeLeave(save);
    onMount(() => {
      entryUrl = location.href;
      depth = history.state?._depth;
      const previous = history.state?.quranLibrary as LibraryView | undefined;
      if (previous) {
        setTab(previous.shelf);
        setFilter(previous.filter);
        setIndex(previous.index);
        toc.restore(previous.toc);
        setRestore(previous);
      } else active = true;
      window.addEventListener("pagehide", save);
      document.addEventListener("scrollend", save, true);
      onCleanup(() => {
        window.removeEventListener("pagehide", save);
        document.removeEventListener("scrollend", save, true);
      });
    });
    createEffect(() => {
      const previous = restore();
      if (!previous || !data() || !toc.ready()) return;
      const frame = requestAnimationFrame(() => {
        if (deck() && !toc.isFiltered()) slide(previous.index, false);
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
            <div class="library-shelf-tabs">
              <For each={shelves()}>
                {(s, i) => (
                  <button
                    aria-pressed={i() === tab()}
                    onClick={() => choose(i())}
                  >
                    {s.label}
                  </button>
                )}
              </For>
            </div>
            <label class={p.quran ? "library-shelf-tools ux-rail-search" : "book-filter-box"}>
              <Icon name="funnel" />
              <input
                type="search" class="book-filter"
                aria-label="Search books"
                placeholder="Search books"
                value={filter()}
                onInput={(e) => {
                  setFilter(e.currentTarget.value);
                  setIndex(0);
                }}
              />
              {p.quran && <button type="button" aria-label="Clear book search" onClick={() => setFilter("")}><Icon name="x-lg" /></button>}
            </label>
  </>;
  return (
    <main class={
      p.quran
        ? "quran-library ux-system row g-0 ux-book-toc container-fluid"
        : p.catalog ? "quran-library ux-system row g-0" : "home-library ux-system"
    }>
      <Show when={!p.catalog}><LibrarySupport /></Show>
      <Title>{title()} · IslamDB</Title>
      <section class="shelf-column" classList={{"col-lg": p.quran || p.catalog}}>
        <div class={p.quran ? "quran-library-header" : "home-library-heading"}>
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
        <Show when={p.catalog}>
          <div class="catalog-phone-search">{catalogFilter()}</div>
          <Show when={!filtered()}>
            <h2>Highlighted books</h2>
          </Show>
        </Show>
        <section
          hidden={(p.catalog && filtered()) || (p.quran && toc.isFiltered())}
          class="library-shelf"
          data-deck={deck() ? "" : undefined}
          data-layout={deck() ? "covers" : "directory"}
        >
          <div class="library-shelf-toolbar" hidden={p.catalog || p.quran}>
            <Show when={!p.quran}>{shelfControls()}</Show>
          </div>
          <nav
            class="library-volumes"
            ref={track}
            aria-label="Book shelf"
            on:scrollend={() => {
              if (track?.clientWidth && deck() && track.children[0])
                setIndex(
                  Math.round(
                    track.scrollLeft /
                      (track.children[0] as HTMLElement).offsetWidth,
                  ),
                );
            }}
          >
            <For each={books()}>
              {(b, i) => (
                <a
                  class="library-volume"
                  href={href(b)}
                  data-position={
                    i() === index()
                      ? "center"
                      : i() < index()
                        ? "before"
                        : "after"
                  }
                  onClick={(e) => {
                    if (deck() && index() !== i()) {
                      e.preventDefault();
                      slide(i());
                    }
                  }}
                >
                  <span class="volume-content">
                    <span class="volume-face">
                      <Icon name={volumeIcons[b.type] || "book"} />
                    </span>
                    <span class="volume-name">{b.name_en}</span>
                    <span class="volume-arabic" dir="rtl">
                      {b.name}
                    </span>
                    <span class="volume-author">{b.author}</span>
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
          <Show when={filter() && !books().length}>
            No books match your search.
          </Show>
        </section>
        <Show when={p.quran}>
          <toc.Contents />
        </Show>
        <Show when={p.catalog}>
          <Show when={group()}>
            <button onClick={() => setGroup("")}>
              {data()?.groups?.find((g: Row) => g.id === group())?.label} ×
            </button>
          </Show>
          <Show when={badge()}>
            <button onClick={() => setBadge("")}>{badge()} ×</button>
          </Show>
          <Show when={size()}>
            <button onClick={() => setSize("")}>{size()} ×</button>
          </Show>
          <div class="catalog-rows">
            <For
              each={directory()}
              fallback={<p>No books match your search.</p>}
            >
              {(b) => (
                <article>
                  <a href={href(b)}>
                    <strong>
                      {b.name_en}{" "}
                      <small class="catalog-lang">{b.language}</small>
                    </strong>
                    <span dir="rtl" lang="ar">
                      {b.name}
                    </span>
                    <small>
                      {[b.author, b.deathLabel].filter(Boolean).join(" · ")}
                    </small>
                    <small class="catalog-author-ar" lang="ar" dir="rtl">
                      {b.authorAr}
                    </small>
                  </a>
                  <button
                    aria-label={"Book details: " + b.name_en}
                    onClick={() => {
                      setDetail(b);
                      details.showModal();
                    }}
                  >
                    <Icon name="info-circle" />
                  </button>
                </article>
              )}
            </For>
          </div>
          <dialog class="surface-dialog catalog-details" ref={details}>
            <button aria-label="Close" onClick={() => details.close()}>
              <Icon name="x-lg" />
            </button>
            <Show when={detail()}>
              {(b) => (
                <>
                  <h2>{b().name_en}</h2>
                  <p dir="rtl" lang="ar">
                    {b().name}
                  </p>
                  <div class="tools d-flex flex-wrap align-items-center">
                    <span>{collection()[1]}</span>
                    <button
                      onClick={() => {
                        setBadge(b().language);
                        details.close();
                      }}
                    >
                      {b().language}
                    </button>
                    <Show when={b().size}>
                      <button
                        onClick={() => {
                          setSize(b().size);
                          details.close();
                        }}
                      >
                        {b().size}
                      </button>
                    </Show>
                  </div>
                  <p>{b().title_en}</p>
                  <p dir="rtl" lang="ar">
                    {b().title}
                  </p>
                  <p>
                    {[b().author, b().deathLabel].filter(Boolean).join(" · ")}
                  </p>
                  <Show when={b().publication}>
                    <p>{b().publication}</p>
                  </Show>
                  <p dir="rtl" lang="ar">
                    {b().authorAr}
                  </p>
                  <Markdown text={b().description} />
                  <For
                    each={(data()?.groups || []).filter((g: Row) =>
                      g.aliases.includes(b().alias),
                    )}
                  >
                    {(g) => (
                      <button
                        onClick={() => {
                          setGroup(g.id);
                          details.close();
                        }}
                      >
                        {g.label}
                      </button>
                    )}
                  </For>
                  <a class="ux-primary-action" href={href(b())}>
                    Open book
                  </a>
                </>
              )}
            </Show>
          </dialog>
        </Show>
      </section>
      <Show when={p.quran}>
        <toc.Rail />
      </Show>
      <Show when={p.catalog}>
        <aside class="book-rail col-lg-3">
          <h2>Book groups</h2>
          {catalogFilter()}
          <For each={data()?.groups}>
            {(g) => (
              <div>
                <button onClick={() => setGroup(g.id)}>{g.label}</button>
                <small>
                  {(data()?.books || [])
                    .filter((b: Row) => g.aliases.includes(b.alias))
                    .map((b: Row) => b.name_en)
                    .join(" · ")}
                </small>
              </div>
            )}
          </For>
          <Show when={!data()?.groups?.length}>
            <div>
              {collection()[1]}
              <small>
                {directory()
                  .map((b: Row) => b.name_en)
                  .join(" · ")}
              </small>
            </div>
          </Show>
        </aside>
      </Show>
      <Show when={!p.quran && !p.catalog}>
        <div class="home-reading-layout">
          <div>
            <div class="home-reading-heading">
              <h2>Hadith Reminder</h2>
              <button onClick={() => refetch()}>
                <Icon name="arrow-clockwise" /> Another reminder
              </button>
            </div>
            <Show when={rem()}>
              {(r) => (
                <HadithCard
                  book={{
                    alias: r().alias,
                    shortName: r().shortName,
                    shortName_en: r().bookName,
                  }}
                  item={r()}
                />
              )}
            </Show>
          </div>
          <aside class="home-articles-rail">
            <h2>From the community</h2>
            <For each={data()?.articles}>
              {(r) => (
                <a class="entry article-preview" href={r.url}>
                  <img
                    src={r.coverUrl?.replace(
                      /^\/community\/media\//,
                      "/api/v1/community/media/",
                    )}
                    alt=""
                  />
                  <span>
                    {r.title}
                    <small>
                      {r.category}　@{r.authorHandle}
                    </small>
                  </span>
                </a>
              )}
            </For>
          </aside>
        </div>
      </Show>
    </main>
  );
}

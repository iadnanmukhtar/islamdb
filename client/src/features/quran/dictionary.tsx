import { GharibDictionary } from "./gharib";
import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import {
  containDialogArrowKey,
  dismissDialogBackdrop,
} from "../reader/dialog-events";
import {
  dictionaryCommentary,
  dictionaryTextParts,
  scholarlyHeading,
  benefitHeading,
  linguisticHeading,
  quranHeading,
} from "../../../../shared/dictionary-commentary";
import { BookPage } from "../reader/book-page";
import { useReadingCatalog } from "./reading-catalog";
import { InlineText } from "../admin/inline-text";
import { readerResource } from "../admin/reader-refresh";
import { dictionaryEditField, dictionaryEditId } from "../../../../shared/dictionary-key";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { createDetailSection } from "../reader/detail-section";
import { FilterSearch } from "../../shared/filter-search";
import { DialogPageControls } from "../../shared/dialog-heading";
import { ViewTabs } from "../../shared/view-tabs";
import { CountPill } from "../../shared/count-pill";
import {
  For,
  Show,
  Match,
  Switch,
  createResource,
  createMemo,
  createSignal,
  createUniqueId,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { Portal, getRequestEvent, isServer } from "solid-js/web";
import { useLocation, Navigate } from "@solidjs/router";
import { Link, Title } from "@solidjs/meta";
import { json, type Row } from "../../shared/data";
import { readerHref } from "../../shared/reader-link";
import { siteBrand } from "../../shared/site-brand";
import {
  LanguageColumns,
  createReaderLanguage,
} from "../hadith/language-columns";
import { dictionaryPath, dictionarySearch } from "./dictionary-data";
import { DictionaryIndex, DictionaryWordLink } from "./dictionary-index";
import { DictionaryPages } from "./dictionary-pages";
import { DictionaryCorpus } from "./dictionary-corpus";
import { RelatedAyah } from "./ayah-study";
import { AyahDialog, type OpenAyahDialog } from "./ayah-dialog";
import { devicePreferences } from "../settings/preferences";
import "./dictionary.css";

// Returning to the current word or āyah doesn't remount the reader.
// Leave modified clicks alone so the original search or dialog stays open.
function returnsToReader(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
      event.altKey || event.shiftKey || !(event.target instanceof Element)) return false;
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  return link && !link.target && link.origin === location.origin && link.pathname === location.pathname;
}

function useDictionaryTitle() {
  const catalog = useReadingCatalog();
  return () => catalog()?.dictionary.name_en ?? "";
}

export function DictionaryPage() {
  const dictionaryTitle = useDictionaryTitle();
  const loc = useLocation();
  const word = () => decodeURIComponent(loc.pathname.split("/")[3] || "");
  const [term, setTerm] = createSignal("");
  const filtering = createMemo(() => !!term().trim());
  const [search, setSearch] = createSignal("");
  createEffect(() => {
    word();
    setTerm("");
    setSearch("");
  });
  createEffect(() => {
    const q = term().trim();
    const timer = setTimeout(() => setSearch(q), 100);
    onCleanup(() => clearTimeout(timer));
  });
  const [offset, setOffset] = createSignal(0);
  createEffect(() => {
    search();
    setOffset(0);
  });
  const [matches] = createResource(
    () => !!search() && { q: search(), offset: offset() },
    ({ q, offset }) => dictionarySearch(q, offset),
  );
  const path = () =>
    word()
      ? "/quran/dictionary/" +
        encodeURIComponent(word()) +
        (loc.pathname.split("/")[4] ? "/" + loc.pathname.split("/")[4] : "")
      : "";
  const entry = createDictionaryEntry(path);
  const origin = isServer ? new URL(getRequestEvent()!.request.url).origin : location.origin;
  // The redirect and document metadata must agree, including sense suffixes.
  // Ignore the previous resource while navigating between dictionary entries.
  const canonicalPath = () => {
    if (!word()) return "/quran/dictionary";
    if (entry.loading || entry.error) return;
    const current = entry();
    if (current?.requested !== path()) return;
    return current.row.path || dictionaryPath(current.row.word);
  };
  const redirect = () => {
    const canonical = canonicalPath();
    if (
      !canonical ||
      decodeURIComponent(canonical) === decodeURIComponent(loc.pathname)
    )
      return;
    return canonical + loc.search + loc.hash;
  };
  const pageTitle = () => {
    if (!word()) return dictionaryTitle();
    const row = entry.loading || entry.error ? undefined : entry()?.row;
    const label = [row?.headword || word(), row?.gloss?.trim()]
      .filter(Boolean)
      .join(" — ");
    return label + " | " + dictionaryTitle() + " · " + siteBrand(loc.pathname).name;
  };
  const railEntry = () =>
    !filtering() && !entry.loading && !entry.error && entry();
  function filterWord(value: string) {
    // Align the results with the sticky rail before hiding a long entry.
    // Scrolling all the way to zero would shift the focused field down.
    if (value.trim() && window.scrollY) {
      const reading = document.getElementById("reading");
      const rail = reading?.parentElement?.querySelector(".hadith-detail-rail");
      if (reading && rail?.getClientRects().length) {
        const top = reading.getBoundingClientRect().top - rail.getBoundingClientRect().top;
        if (top < 0) window.scrollBy({ top, behavior: "instant" });
      }
    }
    setTerm(value);
  }
  const Search = (props: { mobile?: boolean }) => (
    <FilterSearch
      mobile={props.mobile}
      icon="search"
      class={props.mobile ? "dictionary-search" : "dictionary-search mb-2"}
      label="Search a word or root"
      value={term()}
      onChange={filterWord}
    />
  );
  const Content = () => (
    <>
      <Title>{pageTitle()}</Title>
      <Show when={redirect()} keyed>
        {(href) => {
          if (!isServer) return <Navigate href={href} />;
          const event = getRequestEvent();
          if (event) {
            event.response.status = 301;
            event.response.headers.set("Location", href);
          }
          return null;
        }}
      </Show>
      <h1 class="ux-page-title">
        <a href={readerHref("/quran/dictionary")}>{dictionaryTitle()}</a>
      </h1>
      <Show
        when={word()}
        fallback={
          <input
            class="form-control"
            type="search"
            dir="auto"
            aria-label="Search a word or root"
            placeholder="Search a word or root"
            value={term()}
            onInput={(e) => setTerm(e.currentTarget.value)}
          />
        }
      >
        <Search mobile />
      </Show>
      {/* Keep the loaded entry and its āyāt mounted while filtering. */}
      <Show when={word()}>
        <div hidden={filtering()}>
          <DictionaryDetail entry={entry} />
        </div>
      </Show>
      <Show when={!word()}>
        <div hidden={filtering()}>
          <DictionaryIndex />
        </div>
      </Show>
      <Show when={filtering()}>
        <Show
          when={matches.error}
          fallback={
            <Show
              when={term().trim() === search() && !matches.loading}
              fallback="Searching…"
            >
              <For each={matches()?.items} fallback="No matching words.">
                {(row) => (
                  <DictionaryWordLink
                    word={row.word}
                    headword={row.headword}
                    gloss={row.gloss}
                    part={row.part}
                    path={row.path}
                    onOpen={(event) => {
                      if (returnsToReader(event)) setTerm("");
                    }}
                  />
                )}
              </For>
              <Show when={offset() > 0 || (matches()?.total || 0) > 40}>
                <nav aria-label="Word results">
                  <button
                    class="btn btn-link"
                    disabled={!offset()}
                    onClick={() => setOffset((n) => n - 40)}
                  >
                    Previous
                  </button>
                  {offset() + 1}–{offset() + (matches()?.items.length || 0)} of{" "}
                  {matches()?.total}
                  <button
                    class="btn btn-link"
                    disabled={offset() + 40 >= (matches()?.total || 0)}
                    onClick={() => setOffset((n) => n + 40)}
                  >
                    Next
                  </button>
                </nav>
              </Show>
            </Show>
          }
        >
          Search unavailable
        </Show>
      </Show>
    </>
  );
  const layout = (
    <Show
      when={word()}
      fallback={
        <div class="dictionary-page" classList={{ "dictionary-searching": filtering() }}>
          <Content />
        </div>
      }
    >
      <BookPage layout="detail" class="detail">
        <section id="reading" class="col-lg dictionary-page" classList={{ "dictionary-searching": filtering() }}>
          <Content />
        </section>
        <BookHeadingRail
          class="col-lg-3 hadith-detail-rail"
          label="Dictionary contents"
          header={
            <>
              <a
                class="hadith-rail-book book-heading-kicker"
                href={readerHref("/quran/dictionary")}
              >
                {dictionaryTitle()}
              </a>
              <Search />
            </>
          }
        >
          <Show when={railEntry()} keyed>
            {(data) => <DictionaryLinks data={data} />}
          </Show>
        </BookHeadingRail>
      </BookPage>
    </Show>
  );
  return (
    <>
      <Show when={canonicalPath()}>
        {(canonical) => <Link rel="canonical" href={origin + canonical()} />}
      </Show>
      {layout}
    </>
  );
}

function DictionaryLinks(p: { data: DictionaryEntry }) {
  const active = createDetailSection(
    "#reading .dictionary-layout .hadith-details > section",
    "dictionary-" + p.data.available[0]?.[0],
  );
  return (
    <For each={p.data.available}>
      {([slug, en, , items]) => (
        <a
          aria-current={
            active() === "dictionary-" + slug ? "location" : undefined
          }
          href={"#dictionary-" + slug}
        >
          {en}
          <Show when={["context", "commentary", "verses"].includes(slug)}>
            <CountPill>{items.length}</CountPill>
          </Show>
        </a>
      )}
    </For>
  );
}

export function DictionaryModal(p: { reference?: string; path: string; close: () => void }) {
  const dictionaryTitle = useDictionaryTitle();
  const [selection, select] = createSignal("");
  const entry = createDictionaryEntry(() => selection() || p.path);
  const titleId = createUniqueId();
  // Tab destinations are already canonical, even while the new entry loads.
  const canonicalPath = () =>
    selection() || (!entry.error && entry.latest?.row.path) || p.path;
  let dialog!: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    onCleanup(() => dialog.close());
  });
  return (
    <Portal>
      <dialog
        ref={dialog}
        class="ui-dialog dictionary-modal"
        aria-labelledby={titleId}
        on:keydown={containDialogArrowKey}
        onClick={(event) => {
          if (returnsToReader(event)) dialog.close();
          else dismissDialogBackdrop(event);
        }}
        onClose={p.close}
      >
        <header class="ui-dialog-heading">
          <h2 id={titleId}>{dictionaryTitle()}</h2>
          <DialogPageControls
            label="Dictionary controls"
            href={readerHref(canonicalPath())}
            autofocus
            onClose={() => dialog.close()}
          />
        </header>
        <div class="dictionary-modal-body">
          <DictionaryDetail entry={entry} selectedPath={canonicalPath()} onSelect={select} reference={p.reference} modal />
        </div>
      </dialog>
    </Portal>
  );
}
function DictionaryText(p: { text: string }) {
  return (
    <For each={dictionaryTextParts(p.text)}>
      {(part) =>
        part.ref ? (
          <a
            class="dictionary-reference"
            dir="rtl"
            href={readerHref("/quran:" + part.ref)}
          >
            {part.text}
          </a>
        ) : (
          part.text
        )
      }
    </For>
  );
}

function DictionaryList(p: {
  items: DictionaryEntry["contexts"];
  inline: boolean;
  editId: string;
  word: string;
}) {
  const field = (i: number) => dictionaryEditField(p.word, p.inline ? "context" : "scholars", i);
  return (
    <ul class="dictionary-meanings">
      <For each={p.items}>
        {(item, i) => (
          <li>
            <p>
              <InlineText block kind="dictionary" id={p.editId} field={field(item.ordinal ?? i())}
                label={`Edit ${p.inline ? "context" : "scholarly view"} ${i() + 1} for ${p.word}`}>
                <Show when={item.phrase}>
                  <strong>{item.phrase}</strong>{" "}
                </Show>
                <DictionaryText text={item.text} />
              </InlineText>
              <Show when={item.attribution}>
                {(value) => (
                  <>
                    {" "}
                    <small
                      class="dictionary-attribution"
                      classList={{ "dictionary-inline": p.inline }}
                    >
                      <Show when={!p.inline} fallback={<DictionaryText text={value()} />}>
                        <InlineText kind="dictionary" id={p.editId} field={field(i()) + ":attribution"}
                          label={`Edit attribution ${i() + 1} for ${p.word}`}>
                          <DictionaryText text={value()} />
                        </InlineText>
                      </Show>
                    </small>
                  </>
                )}
              </Show>
            </p>
          </li>
        )}
      </For>
    </ul>
  );
}

function DictionaryVerses(p: { path: string }) {
  const [work, setWork] = createSignal(defaultTranslationAlias);
  const [selected, setSelected] = createSignal<Row>();
  let openAyah!: OpenAyahDialog;
  function showTranslations(verse: Row) {
    setSelected(verse);
    openAyah(verse.ref, "translations");
  }
  onMount(() =>
    setWork(devicePreferences().translations?.preferredAlias || defaultTranslationAlias),
  );
  return (
    <div class="quran-related-list">
      <DictionaryPages
        path={"/reader" + p.path + "/verses?work=" + encodeURIComponent(work())}
        label="āyāt"
      >
        {(v) => (
          <RelatedAyah
            verse={v}
            referenceLabel={v.referenceLabel}
            highlights={v.highlights}
            onTranslations={showTranslations}
          />
        )}
      </DictionaryPages>
      <AyahDialog
        markerOnly
        allTranslations
        refNum={selected()?.ref}
        chapter={selected()?.chapter}
        translationAlias={selected()?.translationAlias}
        bindOpen={(open) => (openAyah = open)}
      />
    </div>
  );
}

type DictionarySection = [
  slug: string,
  english: string,
  arabic: string,
  items: string[],
  translation?: string,
];
type DictionaryEntry = {
  row: Row;
  available: DictionarySection[];
  contexts: ReturnType<typeof dictionaryCommentary>["contexts"];
  scholars: ReturnType<typeof dictionaryCommentary>["scholars"];
};

function createDictionaryEntry(path: () => string) {
  const [entry] = readerResource(
    () => path() || false,
    async (term) => {
      const row: Row | undefined = (await json("/reader" + term)).items[0];
      if (!row) return;
      const refs = [...new Set<string>(row.refs)];
      const { linguistic, quranic, commentary, scholars, benefits, contexts } =
        dictionaryCommentary(row);
      const sections: DictionarySection[] = [
        // The word gloss belongs to the headword. Only a translation of
        // the full definition can occupy the English column here.
        ["meaning", "Meaning", "المعنى", [row.arabic], row.definition_en],
        ["morphology", "Morphology", "التحليل الصرفي", [row.morphology]],
        [
          "corpus",
          "Corpus analysis",
          "التحليل اللغوي",
          row.corpus?.map((form: Row) => form.ref) ?? [],
        ],
        ["linguistic", "Linguistic Meaning", linguisticHeading, linguistic],
        ["quranic", "Quranic Meaning", quranHeading, quranic],
        ["commentary", "Commentary", "البيان", commentary],
        [
          "scholars",
          "Scholarly views",
          scholarlyHeading,
          scholars.map((q) => q.text),
        ],
        ["benefit", "Benefit", benefitHeading, benefits],
        ["context", "In context", "حسب السياق", contexts.map((q) => q.text)],
        ["verses", "Āyāt", "الآيات", refs],
      ];
      const extra: Row[] = row.forms?.slice(1) || [];
      const available = sections.filter(
        (s) =>
          s[4] ||
          s[3]?.some(Boolean) ||
          extra.some((form) => form[s[0]]?.length),
      );
      for (const section of available) {
        if (["commentary", "context"].includes(section[0]))
          section[3] = section[3].concat(
            extra.flatMap((f) => f[section[0]] || []),
          );
      }
      return { row, available, scholars, contexts, requested: term };
    },
  );
  return entry;
}

function DictionaryDetail(p: {
  entry: ReturnType<typeof createDictionaryEntry>;
  modal?: boolean;
  reference?: string;
  selectedPath?: string;
  onSelect?: (path: string) => void;
}) {
  const entry = p.entry;
  const [only, change] = createReaderLanguage();

  const id = (s: string) => (p.modal ? "lookup-" : "dictionary-") + s;
  const prefix = id("sense");
  // Keep the tablist mounted while a new sense loads so arrow-key focus
  // stays on the selected control in both the reader and the native dialog.
  const tabs = createMemo<{ part: string; path: string }[]>(() =>
    entry.error ? [] : entry.latest?.row.tabs ?? [],
  );
  const selected = () => {
    const path = p.selectedPath || entry.latest?.row.path;
    return String(tabs().findIndex((tab) => tab.path === path));
  };
  const action = p.onSelect
    ? { onSelect: (i: string) => p.onSelect?.(tabs()[Number(i)].path) }
    : { href: (i: string) => readerHref(tabs()[Number(i)].path) };
  return (
    <Show when={!entry.error} fallback="Dictionary unavailable">
      <div class="dictionary-layout">
        <Show when={tabs().length > 1}>
          <ViewTabs
            id={id("tabs")}
            prefix={prefix}
            label="Part of speech"
            labels={Object.fromEntries(tabs().map((tab, i) => [i, tab.part]))}
            selected={selected()}
            {...action}
          />
        </Show>
        <Show when={!entry.loading} fallback="Loading…">
          <Show when={entry()} keyed fallback="No matching word.">
            {({ row, available, scholars, contexts }) => {
              const editId = dictionaryEditId(row.path || dictionaryPath(row.word));
              const counts = row.counts;
              return (
                <div
                  class="hadith-details"
                  role={tabs().length > 1 ? "tabpanel" : undefined}
                  id={tabs().length > 1 ? prefix + "-view-" + selected() : undefined}
                  aria-labelledby={tabs().length > 1 ? prefix + "-tab-" + selected() : undefined}
                >
                  <header dir="ltr">
                    <Show when={row.gloss}>
                      <span lang="en">
                        <InlineText kind="dictionary" id={editId} field="gloss_en" label="Edit English gloss">
                          {row.gloss}
                        </InlineText>
                      </span>
                    </Show>
                    <strong lang="ar" dir="rtl">
                      <InlineText kind="dictionary" id={editId} field="headword" label="Edit Arabic headword">
                        {row.headword}
                      </InlineText>
                    </strong>
                  </header>
                  <div class="dictionary-facts">
                    <Show when={counts?.forms > 1}>
                      <CountPill variant="soft">
                        {counts.forms} forms
                      </CountPill>
                    </Show>
                    <Show when={row.root}>
                      <CountPill variant="soft" class="dictionary-root">
                        Root <bdi lang="ar" dir="rtl">{Array.from(row.root).join(" ")}</bdi>
                      </CountPill>
                    </Show>
                    <Show when={counts}>
                      <CountPill variant="soft">
                        {counts.occurrences} {counts.occurrences === 1 ? "occurrence" : "occurrences"}
                      </CountPill>
                      <CountPill variant="soft">
                        {counts.surahs} {counts.surahs === 1 ? "surah" : "surahs"}
                      </CountPill>
                    </Show>
                  </div>
                  <Show when={row.arabic && row.definition_en}>
                    <LanguageColumns
                      label="Meaning languages"
                      controls={id("meaning")}
                      only={only()}
                      onChange={change}
                    />
                  </Show>
                  <Show when={row.gharib?.length}>
                    <section class="hadith-metadata">
                      <div class="passage-heading"><h2>Gharib al-Quran</h2><h2 lang="ar" dir="rtl">غريب القرآن</h2></div>
                      <GharibDictionary items={row.gharib} reference={p.reference}/>
                    </section>
                  </Show>
                  <For each={available}>
                    {([slug, en, ar, texts, translation]) => (
                      <section id={id(slug)} class="hadith-metadata">
                        <div class="passage-heading">
                          <h2>{en}</h2>
                          <h2 lang="ar" dir="rtl">
                            {ar}
                          </h2>
                        </div>
                        <Switch
                          fallback={
                            <div class="dictionary-columns">
                              <Show
                                when={
                                  translation &&
                                  (!texts?.[0] || only() !== "ar")
                                }
                              >
                                <p lang="en">{translation}</p>
                              </Show>
                              <Show
                                when={
                                  (texts?.[0] ||
                                    row.forms?.some(
                                      (f: Row) => f[slug]?.length,
                                    )) &&
                                  (!translation || only() !== "en")
                                }
                              >
                                <div lang="ar" dir="rtl">
                                  <For each={row.forms || [null]}>
                                    {(form: Row | null, index) => {
                                      const word = form?.word || row.word;
                                      const items = form
                                        ? form[slug]
                                        : slug === "scholars"
                                          ? scholars
                                          : slug === "context"
                                            ? contexts
                                            : texts;
                                      return (
                                        <Show when={items?.length}>
                                          <Show when={index() > 0}>
                                            <div class="dictionary-form-label">
                                              {form?.headword}
                                            </div>
                                          </Show>
                                          {slug === "scholars" ||
                                          slug === "context" ? (
                                            <DictionaryList
                                              items={items}
                                              inline={slug === "context"}
                                              word={word}
                                              editId={editId}
                                            />
                                          ) : (
                                            <For each={items}>
                                              {(t: string, i) => (
                                                <p>
                                                  <InlineText block kind="dictionary" id={editId}
                                                    field={dictionaryEditField(word, slug, i())}
                                                    label={`Edit ${en.toLowerCase()} ${i() + 1} for ${word}`}>
                                                    <DictionaryText text={t} />
                                                  </InlineText>
                                                </p>
                                              )}
                                            </For>
                                          )}
                                        </Show>
                                      );
                                    }}
                                  </For>
                                </div>
                              </Show>
                            </div>
                          }
                        >
                          <Match when={slug === "corpus"}>
                            <DictionaryCorpus analyses={row.corpus} />
                          </Match>
                          <Match when={slug === "verses"}>
                            <DictionaryVerses
                              path={row.path || dictionaryPath(row.word)}
                            />
                          </Match>
                        </Switch>
                      </section>
                    )}
                  </For>
                </div>
              );
            }}
          </Show>
        </Show>
      </div>
    </Show>
  );
}

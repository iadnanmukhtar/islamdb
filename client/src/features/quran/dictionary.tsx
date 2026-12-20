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
import { BookHeadingRail } from "../reader/book-heading-rail";
import { createDetailSection } from "../reader/detail-section";
import { FilterSearch } from "../../shared/filter-search";
import { DialogPageControls } from "../../shared/dialog-heading";
import { CountPill } from "../../shared/count-pill";
import {
  For,
  Show,
  createResource,
  createSignal,
  createUniqueId,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { Portal } from "solid-js/web";
import { useLocation } from "@solidjs/router";
import { Title } from "@solidjs/meta";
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
import { RelatedAyah } from "./ayah-study";
import { AyahDialog, type OpenAyahDialog } from "./ayah-dialog";
import { devicePreferences } from "../settings/preferences";
import "./dictionary.css";

export function DictionaryPage() {
  const loc = useLocation();
  const word = () => decodeURIComponent(loc.pathname.split("/")[3] || "");
  const [term, setTerm] = createSignal("");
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
  const entry = createDictionaryEntry(word);
  const pageTitle = () => {
    if (!word()) return "Quran Dictionary";
    const row = entry.loading || entry.error ? undefined : entry()?.row;
    const label = [row?.headword || word(), row?.gloss?.trim()]
      .filter(Boolean)
      .join(" — ");
    return label + " | Quran Dictionary · " + siteBrand(loc.pathname).name;
  };
  const railEntry = () =>
    !term().trim() && !entry.loading && !entry.error && entry();
  const Search = (props: { mobile?: boolean }) => (
    <FilterSearch
      mobile={props.mobile}
      icon="search"
      class={props.mobile ? "dictionary-search" : "dictionary-search mb-2"}
      label="Search a word or root"
      value={term()}
      onChange={setTerm}
    />
  );
  const Content = () => (
    <>
      <Title>{pageTitle()}</Title>
      <h1 class="ux-page-title">
        <a href={readerHref("/quran/dictionary")}>Quran Dictionary</a>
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
        <div hidden={!!term().trim()}>
          <DictionaryDetail entry={entry} />
        </div>
      </Show>
      <Show when={!word()}>
        <div hidden={!!term().trim()}>
          <DictionaryIndex />
        </div>
      </Show>
      <Show when={term().trim()}>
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
  return (
    <Show
      when={word()}
      fallback={
        <div class="dictionary-page">
          <Content />
        </div>
      }
    >
      <BookPage layout="detail" class="detail">
        <section id="reading" class="col-lg dictionary-page">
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
                Quran Dictionary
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

export function DictionaryModal(p: { word: string; close: () => void }) {
  const entry = createDictionaryEntry(() => p.word);
  const titleId = createUniqueId();
  const canonicalWord = () =>
    (!entry.error && entry.latest?.row.word) || p.word;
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
        onClick={dismissDialogBackdrop}
        onClose={p.close}
      >
        <header class="ui-dialog-heading">
          <h2 id={titleId}>Quran Dictionary</h2>
          <DialogPageControls
            label="Dictionary controls"
            href={readerHref(dictionaryPath(canonicalWord()))}
            autofocus
            onClose={() => dialog.close()}
          />
        </header>
        <div class="dictionary-modal-body">
          <DictionaryDetail entry={entry} modal />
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
}) {
  return (
    <ul class="dictionary-meanings">
      <For each={p.items}>
        {({ text, phrase, attribution }) => (
          <li>
            <p>
              <Show when={phrase}>
                <strong>{phrase}</strong>{" "}
              </Show>
              <DictionaryText text={text} />
              <Show when={attribution}>
                {(value) => (
                  <>
                    {" "}
                    <small
                      class="dictionary-attribution"
                      classList={{ "dictionary-inline": p.inline }}
                    >
                      <DictionaryText text={value()} />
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

function DictionaryVerses(p: { word: string }) {
  const [work, setWork] = createSignal("en-khattab");
  const [selected, setSelected] = createSignal<Row>();
  let openAyah!: OpenAyahDialog;
  function showTranslations(verse: Row) {
    setSelected(verse);
    openAyah(verse.ref, "translations");
  }
  onMount(() =>
    setWork(devicePreferences().translations?.preferredAlias || "en-khattab"),
  );
  return (
    <div class="quran-related-list">
      <DictionaryPages
        path={
          "/reader" +
          dictionaryPath(p.word) +
          "/verses?work=" +
          encodeURIComponent(work())
        }
        label="āyāt"
      >
        {(v) => (
          <RelatedAyah
            verse={v}
            referenceLabel={v.referenceLabel}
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

function createDictionaryEntry(word: () => string) {
  const [entry] = createResource(
    () => word() || false,
    async (term) => {
      const row: Row | undefined = (
        await json("/reader" + dictionaryPath(term))
      ).items[0];
      if (!row) return;
      const refs = [...new Set<string>(row.refs)];
      const { linguistic, quranic, commentary, scholars, benefits, contexts } =
        dictionaryCommentary(row);
      const sections: DictionarySection[] = [
        // The word gloss belongs to the headword. Only a translation of
        // the full definition can occupy the English column here.
        ["meaning", "Meaning", "المعنى", [row.arabic], row.definition_en],
        ["morphology", "Morphology", "التحليل الصرفي", [row.morphology]],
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
      const available = sections.filter((s) => s[4] || s[3]?.some(Boolean));
      return { row, available, scholars, contexts };
    },
  );
  return entry;
}

function DictionaryDetail(p: {
  entry: ReturnType<typeof createDictionaryEntry>;
  modal?: boolean;
}) {
  const entry = p.entry;
  const [only, change] = createReaderLanguage();

  const id = (s: string) => (p.modal ? "lookup-" : "dictionary-") + s;
  return (
    <Show when={!entry.error} fallback="Dictionary unavailable">
      <Show when={!entry.loading} fallback="Loading…">
        <Show when={entry()} keyed fallback="No matching word.">
          {({ row, available, scholars, contexts }) => {
            return (
              <div class="dictionary-layout">
                <div class="hadith-details">
                  <header dir="ltr">
                    <Show when={row.gloss}>
                      <span lang="en">{row.gloss}</span>
                    </Show>
                    <strong lang="ar" dir="rtl">
                      {row.headword}
                    </strong>
                  </header>
                  <div class="dictionary-facts">
                    <Show when={row.root}>
                      <CountPill variant="soft">
                        Root <bdi lang="ar">{row.root}</bdi>
                      </CountPill>
                    </Show>
                    <For each={row.statistics?.slice(0, 2)}>
                      {(stat: string, i) => {
                        const count = stat.match(/\d+/)?.[0];
                        const label = i() ? "surah" : "occurrence";
                        return (
                          <Show when={count}>
                            <CountPill variant="soft">
                              {count} {label}
                              {count === "1" ? "" : "s"}
                            </CountPill>
                          </Show>
                        );
                      }}
                    </For>
                  </div>
                  <Show when={row.arabic && row.definition_en}>
                    <LanguageColumns
                      label="Meaning languages"
                      controls={id("meaning")}
                      only={only()}
                      onChange={change}
                    />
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
                        <Show
                          when={slug === "verses"}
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
                                  texts?.[0] &&
                                  (!translation || only() !== "en")
                                }
                              >
                                <div lang="ar" dir="rtl">
                                  {slug === "scholars" || slug === "context" ? (
                                    <DictionaryList
                                      items={
                                        slug === "scholars"
                                          ? scholars
                                          : contexts
                                      }
                                      inline={slug === "context"}
                                    />
                                  ) : (
                                    <For each={texts}>
                                      {(t) => (
                                        <p>
                                          <DictionaryText text={t} />
                                        </p>
                                      )}
                                    </For>
                                  )}
                                </div>
                              </Show>
                            </div>
                          }
                        >
                          <DictionaryVerses word={row.word} />
                        </Show>
                      </section>
                    )}
                  </For>
                </div>
              </div>
            );
          }}
        </Show>
      </Show>
    </Show>
  );
}

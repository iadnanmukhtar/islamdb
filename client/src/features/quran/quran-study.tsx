import { ayahTitleRange, BrowserTitle } from "../../shared/browser-title";
import { onTranslationSession, signedInUser } from "../account/google-sign-in";
import { defaultTranslationAlias, khattabAlias } from "../../../../shared/quran-translation";
import { createStudyReading } from "./study-reading";
import { StudyHero, translationFields } from "./study-hero";
import { NotFound } from "../../shared/not-found";
import { OrganizePassages } from "../admin/organize-passages";
import { ActionMenu } from "../admin/action-menu";
import { onReaderRefresh } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { RecordAction } from "../admin/record-action";
import { ContentEditor } from "../admin/content-editor";
import { bookEntity, quranPassage } from "../../shared/structured-data";
import { PageMetadata, latestRevision, PageUpdated } from "../../shared/page-metadata";
import { BookPage } from "../reader/book-page";
import { searchBookContext } from "../search/search-book-context";
import { useQuranReadingKeys } from "./quran-reading-keys";
import { ArabicVerse, verseEnding } from "./quran-verse-words";
import type { OpenAyahDialog } from "./ayah-dialog";
import { AyahMarker } from "./ayah-marker";
import { revealRecitedAyah } from "./recited-ayah-scroll";
import { QuranAudioControls, recitationRange, useQuranAudio } from "./quran-study-audio";
import {
  batch,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { useLocation, useNavigate } from "@solidjs/router";
import { alignStudyHero } from "./study-hero-scroll";
import { studyHeroLinkHandler } from "./study-hero-navigation";

import { HttpStatusCode } from "@solidjs/start";
import { load, type Row } from "../../shared/data";
import { BookHeadingMenu } from "../reader/book-heading-menu";
import { SourceHeadingRail } from "../reader/source-heading-rail";
import { ChapterHeading } from "../reader/book-headings";
import { CommentaryBookSwitcher } from "../reader/commentary-book-switcher";
import { publishBookPagination } from "../reader/book-pagination";
import { ReadingActions } from "../reader/reading-actions";
import { passageFragments } from "../reader/passage-text";
import {
  LanguageColumns,
  type ColumnLanguage,
} from "../hadith/language-columns";
import { devicePreferences } from "../settings/preferences";
import { AyahDialog } from "./ayah-study";
import { digits, BasmalahTranslation, QuranBasmalah, QuranSurahHeading } from "./quran-surah-heading";
import {
  ayahNumber,
  headingPath,
  loadStudy,
  studyAddress,
  verseRange,
  type StudyPage,
} from "./quran-study-data";
import "./quran-study.css";

const sectionHref = (d: StudyPage, h: Row) =>
  (d.prefix || "/quran") + "/" + headingPath(h);
const verseHref = (d: StudyPage, ref: string) => d.prefix + "/quran:" + ref;
const inHeading = (h: Row, verse: Row) =>
  ayahNumber(h.start) <= ayahNumber(verse.num) &&
  ayahNumber(verse.num) <= ayahNumber(h.end);

function StudyPassage(p: {
  openAyah: (path: string) => void;
  page: StudyPage;
  showSurah: boolean;
  alias: string;
}) {
  const d = p.page;
  const start = d.address.start;
  const heroGroup = start == null ? undefined : d.groups.find(
    h => ayahNumber(h.start) <= start && start <= ayahNumber(h.end),
  ) ?? d.groups[0];
  const reading = createStudyReading(d.source);
  let openDialog!: OpenAyahDialog;
  const [only, setOnly] = createSignal<ColumnLanguage>();
  const [selected, setSelected] = createSignal<number[]>(
    d.address.start == null ? [] : [d.address.start, d.address.end!],
  );
  const [selecting, setSelecting] = createSignal(false);
  const [target, setTarget] = createSignal(
    d.address.start == null
      ? d.heading.start
      : d.address.surah + ":" + d.address.start,
  );
  const audio = useQuranAudio();
  const player = (h: Row, placement: "desktop" | "phone") => {
    const range = recitationRange(h.start, h.end);
    return range && <QuranAudioControls {...range} placement={placement}/>;
  };
  const active = (n: number) =>
    selected().length && n >= selected()[0] && n <= selected().at(-1)!;
  function choose(ref: string) {
    if (!selecting()) return p.openAyah(verseHref(d, ref));
    setTarget(ref);
    const n = ayahNumber(ref);
    setSelected(
      selecting() && selected().length === 1
        ? [selected()[0], n].sort((a, b) => a - b)
        : [n],
    );
  }
  const [hover, setHover] = createSignal<[number, number]>();
  const highlighted = (first: number, last = first) => {
    const [surah, ayah] = audio.currentRef().split(":").map(Number);
    if (surah === d.address.surah && first <= ayah && ayah <= last) return true;
    const range = hover();
    return !!range && first <= range[1] && last >= range[0];
  };
  const hoverEvents = (first: number, last = first) => ({
    onPointerEnter: (e: PointerEvent) => {
      if (e.pointerType !== "touch") setHover([first, last]);
    },
    onPointerLeave: () => setHover(undefined),
    onFocusIn: () => setHover([first, last]),
    onFocusOut: () => setHover(undefined),
  });
  const chosen = () =>
    d.address.surah +
    ":" +
    selected()[0] +
    (selected().length > 1 && selected()[0] !== selected()[1]
      ? "-" + selected()[1]
      : "");

  const { display, language, translationLabel } = translationFields(d);
  const fragments = createMemo(()=>{
  let nextNote = 0;
  return d.translations.map((t) => {
    const parts = passageFragments(
      display(t) || "",
      t.footnotes_en || t.footnotes_ur || t.footnotes,
      "study-" + d.heading.id + "-" + t.id,
    );
    const base = nextNote;
    nextNote += (parts.notes.match(/class="footnote-item"/g) || []).length;
    parts.body = parts.body.replace(
      />(\[(\d+)\])<\/a>/g,
      (_, label, n) => ">[" + (base + Number(n)) + "]</a>",
    );
    parts.notes = parts.notes.replace(
      /<li value="(\d+)"/g,
      (_, n) => '<li value="' + (base + Number(n)) + '"',
    );
    return { entry: t, ...parts };
  });});
  return (
    <section class="quran-study-passage" data-passage-url={d.path}>
      <Show when={p.showSurah}>
        <ActionMenu label="Surah actions" edge>
        <OrganizePassages page={d}/>
        <ContentEditor kind="heading" id={d.chapter.id} label="surah"/>
        <ContentEditor kind="book" id={d.book.id} label="translation book"/>
        </ActionMenu>
        <QuranSurahHeading chapter={d.chapter} surah={d.address.surah} />
      </Show>
      <nav
        class="passage-context chapter-breadcrumbs"
        aria-label="Reading location"
      >
        <For each={["en", "ar"]}>
          {(lang) => (
            <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
              <a href={"/quran/" + p.alias}>
                {lang === "ar" ? d.book.shortName : d.book.shortName_en}
              </a>{" "}
              ›{" "}
              <a href={"/quran/" + p.alias + "/" + d.address.surah}>
                {lang === "ar"
                  ? digits(d.address.surah) + " " + d.chapter.title
                  : d.address.surah + " " + d.chapter.title_en}
              </a>{" "}
              ›{" "}
              <a href={sectionHref(d, d.parent)}>
                {lang === "ar"
                  ? "مقطع " + digits(Number(d.parent.h2))
                  : "Passage " + Number(d.parent.h2)}
              </a>
            </div>
          )}
        </For>
      </nav>
      <div class="quran-study-section-header">
        <ChapterHeading
          book={{ alias: "quran" }}
          heading={d.parent}
          headingHref={sectionHref(d, d.parent)}
          contextOnly
          adminActions={<Show when={Number(d.parent.level) === 2 && !d.parent.quran_subdivision}>
          <OrganizePassages page={d} heading={d.parent}/>
          <RecordAction kind="heading" id={d.parent.id} op="toc.surahReindex" label="Reindex surah" icon="arrow-repeat"/>
          </Show>}
        />
        <div class="quran-section-heading-actions">
          <AyahDialog
            bindOpen={open => {openDialog = open;}}
            refNum={target()} studyPage={d}
            references={d.source
              .filter((v) => inHeading(d.heading, v))
              .map((v) => v.num)}
            separateTriggers
          />
        </div>
      </div>
      <div class="quran-study-controls">
        <div class="quran-study-tools">
          <button
            aria-pressed={selecting()}
            onClick={() => {
              setSelecting(!selecting());
              setSelected([]);
            }}
          >
            Select ayat
          </button>
          <Show when={selected().length}>
            <a href={verseHref(d, chosen())}>View selected</a>
            <button onClick={() => setSelected([])}>Clear</button>
          </Show>
        </div>
        {player(d.groups[0], "desktop")}
        <LanguageColumns
          label="Passage languages"
          only={only()}
          onChange={setOnly}
        />
      </div>
      <For each={d.groups}>
        {(h, i) => {
          const verses = createMemo(() => d.source.filter((v) => inHeading(h, v)));
          const entries = () => d.translations.filter(
            t =>
              Math.max(t.ayahFrom, ayahNumber(d.heading.start)) >=
                ayahNumber(h.start) && t.ayahFrom <= ayahNumber(h.end),
          );
          return (
            <>
            <Show when={h === heroGroup}>
              <StudyHero page={d} alias={p.alias} closeHref={sectionHref(d, d.parent)}
                renderVerse={reading.variant() ? (verse, select) => reading.render(verse, false, select) : undefined}/>
            </Show>
            <section
              class="quran-study-group"
              id={"heading-" + h.id}
              data-study-heading={h.id}
            >
              <header>
                <Show when={h.level === 3}>
                  <h4>{h.title_en || h.title} <ActionMenu label="Subsection actions">
                    <OrganizePassages page={d} heading={h}/>
                    <ContentEditor kind="heading" id={h.id} label="subsection"/>
                  </ActionMenu></h4>
                </Show>
                <Show when={i() > 0}>{player(h, "desktop")}</Show>
              </header>
              <div class="ui-reading-columns quran-study-columns">
                <Show when={only() !== "ar"}>
                  <div class="quran-study-translation" dir="auto">
                    <BasmalahTranslation reference={verses()[0]?.num} alias={p.alias} />
                    <For each={entries()}>
                      {(t, i) => {
                        const n = Math.max(t.ayahFrom, ayahNumber(h.start)),
                          ref = d.address.surah + ":" + n;
                        return (
                          <div
                            class="quran-study-translation-verse"
                            data-study-ayah={ref}
                            classList={{
                              "quran-study-selected": !!active(n),
                              "ayah-hover-pair": highlighted(n, t.ayahTo),
                            }}
                            {...hoverEvents(n, t.ayahTo)}
                          >
                            <a
                              href={verseHref(d, ref)}
                              role={selecting() ? "button" : undefined}
                              aria-label={
                                (selecting()
                                  ? "Select Quran "
                                  : "Study Quran ") + ref
                              }
                              onClick={(e) => {
                                if (selecting() && !e.metaKey && !e.ctrlKey) {
                                  e.preventDefault();
                                  choose(ref);
                                }
                              }}
                            >
                              <sup>{translationLabel(n, t.ayahTo, i() === 0)}</sup>
                            </a>{" "}
                            <InlineText kind="commentary" id={t.id} field={language(t)==="ar"?"text":"text_"+language(t)}><span
                              class="quran-study-verse-text"
                              lang={language(t)}
                              dir={language(t) === "en" ? "ltr" : "rtl"}
                              onClick={(e) => {
                                if (
                                  (e.target as Element).closest("a") ||
                                  window.getSelection()?.toString()
                                )
                                  return;
                                if (e.metaKey || e.ctrlKey)
                                  window.open(
                                    verseHref(d, ref),
                                    "_blank",
                                    "noopener",
                                  );
                                else choose(ref);
                              }}
                              innerHTML={fragments().find(f=>f.entry.id===t.id)?.body || ""}
                            /></InlineText>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
                {player(h, "phone")}
                <Show when={only() !== "en"}>
                  <div class="quran-study-arabic" dir="rtl" lang="ar">
                    <QuranBasmalah reference={verses()[0]?.num} />
                    <For each={verses()}>
                      {(v) => (
                        <>
                          <span
                            class="quran-study-arabic-verse"
                            data-script={reading.field(v)}
                            data-study-ayah={v.num}
                            classList={{
                              "quran-study-selected": !!active(
                                ayahNumber(v.num),
                              ),
                              "ayah-hover-pair": highlighted(ayahNumber(v.num)),
                            }}
                            {...hoverEvents(ayahNumber(v.num))}
                          >
                            <a
                              href={verseHref(d, v.num)}
                              title={"Study Quran " + v.num}
                              onClick={(e) => {
                                if (selecting() && !e.metaKey && !e.ctrlKey) {
                                  e.preventDefault();
                                  choose(v.num);
                                }
                              }}
                            >
                              <Show when={reading.variant()} fallback={
                                <InlineText kind="ayah" id={v.id} field={reading.field(v)}>
                                  <ArabicVerse verse={v} field={reading.field(v)} words={d.words[ayahNumber(v.num)]} />
                                </InlineText>
                              }>{_ => reading.render(v, true)}</Show>
                            </a>
                            {" "}
                            <AyahMarker
                              openDialog={(ref, view) => openDialog(ref, view)}
                              verseId={v.id}
                              reference={v.num}
                              ending={reading.variant() ? reading.ending(v) : verseEnding(v, reading.field(v))}
                              href={verseHref(d, v.num)}
                            />
                          </span> <ContentEditor kind="ayah" id={v.id} label={"ayah " + v.num}/>{" "}
                        </>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </section>
            </>
          );
        }}
      </For>
      <Show when={only() !== "ar" && fragments().some((t) => t.notes)}>
        <aside class="quran-study-endnotes">
          <For each={fragments().filter((t) => t.notes)}>
            {(t) => <div innerHTML={t.notes} />}
          </For>
        </aside>
      </Show>

      <ReadingActions
        book={{ alias: "quran", type: "quran" }}
        item={d.heading}
        headingUrl={sectionHref(d, d.heading)}
        quranTranslation={p.alias}
        quranPassage={{
          reference: verseRange(d.heading.start, d.heading.end),
          firstAyahId: d.source[0]?.id,
        }}
        renderPassage={(toolbar) => <footer class="quran-study-tools">{toolbar()}</footer>}
      />
    </section>
  );
}

// A passage owns selection, dialog and audio state for its original ranges.
// Only retain that state across refreshes that leave its structure intact.
function samePassage(a: StudyPage, b: StudyPage) {
  const same = (x: Row, y: Row) => x.id === y.id && x.start === y.start && x.end === y.end;
  return same(a.parent, b.parent) && same(a.heading, b.heading) &&
    a.groups.length === b.groups.length && a.groups.every((h, i) => same(h, b.groups[i]));
}

function StudyReader(p: { initial: StudyPage; alias: string; books: Row[] }) {
  useQuranReadingKeys();
  const audio = useQuranAudio();
  onCleanup(audio.stop);
  const [pages, setPages] = createStore([p.initial]);
  const [current, setCurrent] = createSignal(pages[0]);
  const [activeId, setActiveId] = createSignal(
    Number(p.initial.focusHeading.id),
  );
  const [bar, setBar] = createSignal<HTMLElement>(),
    [failure, setFailure] = createSignal(false),
    [busy, setBusy] = createSignal(false);
  let main!: HTMLElement,
    disposed = false;
  const navigate = useNavigate();
  createEffect(() => {
    const ref = audio.currentRef();
    if (!ref) return;
    const frame = requestAnimationFrame(() => {
      const target = Array.from(main.querySelectorAll(`[data-study-ayah="${ref}"]`))
        .find(element => element.getClientRects().length);
      if (target) revealRecitedAyah(target, [bar(), main.querySelector(".commentary-book-switcher")]);
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  function scrollToHero(path: string) {
    const hero = main.querySelector<HTMLElement>(`[data-passage-url="${CSS.escape(path)}"] .quran-study-hero`);
    if (hero) alignStudyHero(hero);
  }
  function openAyah(path: string) {
    if (path === location.pathname && path === p.initial.path) {
      scrollToHero(path);
      return;
    }
    navigate(path, { scroll: false });
  }
  const headings = createMemo(() =>
    current().sections.flatMap((h) =>
      h.id === current().parent.id ? [h, ...current().children] : [h],
    ),
  );
  const activeHeading = () =>
    headings().find((h) => Number(h.id) === activeId()) || current().heading;
  const title = () =>
    current().address.start != null
      ? "Quran " +
        current().address.surah +
        ":" +
        current().address.start +
        (current().address.end !== current().address.start
          ? "-" + current().address.end
          : "")
      : current().chapter.title_en + " · " + current().heading.title_en;
  const metaReference = () => {
    const { address, heading } = current();
    if (address.start == null) return verseRange(heading.start, heading.end);
    return verseRange(address.surah + ":" + address.start, address.surah + ":" + address.end);
  };
  const canonicalStudy = () => "/quran/" + encodeURIComponent(p.alias) + "/" +
    (current().address.start == null ? headingPath(current().heading) : "quran:" + metaReference());
  const browserTitle = () => {
    const { address, book, chapter, heading } = current();
    const section = address.start == null;
    return [
      section ? "§" + headingPath(heading).replaceAll("/", ".") : ayahTitleRange(metaReference()),
      p.alias === defaultTranslationAlias ? "Sahih International" : book.shortName_en || book.name_en,
      chapter.title_en, section && heading.title_en,
    ];
  };
  const metadataTitle = () => {
    const { address, book, chapter, heading, parent, focusHeading } = current();
    const surah = "Surah " + chapter.title_en;
    const section = "§" + headingPath(parent).replaceAll("/", ".");
    if (address.start == null)
      return [surah + " " + section, book.shortName_en, heading.title_en].filter(Boolean).join(" | ");
    const detail = focusHeading.title_en || heading.title_en;
    return [surah + " " + metaReference(), address.end !== address.start ? section + " " + detail : detail].filter(Boolean).join(" | ");
  };
  const translationExcerpt = () => {
    const { address, translations } = current();
    return translations.filter(row => address.start == null || row.ayahFrom <= address.end! && row.ayahTo >= address.start)
      .map(row => row.text_en || row.text).filter(Boolean).join(" ");
  };
  const revision = () => latestRevision(current().source.map(row => row.lastfixed));
  const [visibleAyah, setVisibleAyah] = createSignal<string>();
  const reference = () =>
    current().address.start != null
      ? current().address.surah + ":" + current().address.start
      : visibleAyah() || activeHeading().start;
  publishBookPagination(() => ({
    chapterReader: true,
    studyLocation: { url: current().path, reference: reference() },
    navigate: current().address.start != null ? openAyah : undefined,
    previous: current().previous || undefined,
    next: current().next || undefined,
  }));
  const query = useLocation().search;
  const [disabled, setDisabled] = createSignal<string[]>([]);
  onMount(() =>
    setDisabled(devicePreferences().translations?.disabledAliases || []),
  );
  const choices = createMemo(() =>
    p.books
      .filter((b) => b.alias === p.alias || !disabled().includes(b.alias))
      .map((b) => ({
        alias: b.alias,
        label: b.shortName_en || b.name_en,
        search: b.name_en,
        href:
          "/quran/" +
          encodeURIComponent(b.alias) +
          "/" +
          current().path.replace(/^\/quran\/(?:[^/\d][^/]*\/)?|^\//, "") +
          locationSearch(),
      })),
  );
  function locationSearch() {
    return p.initial.path === current().path ? query : "";
  }
  // A split or merge can change the next link at a surah boundary. Refresh
  // the initial and appended passages together, retaining only the contiguous
  // run around the reader's current page. Never prepend missing passages.
  let generation = 0, refreshing = false;
  onReaderRefresh(async () => {
    const ticket = ++generation;
    refreshing = true;
    setBusy(false);
    try {
      const results = await Promise.allSettled(pages.map(page => loadStudy(page.path, p.alias)));
      if (disposed || ticket !== generation) return;
      const active = pages.indexOf(current());
      const selected = results[active];
      if (selected.status === "rejected") throw selected.reason;
      const fresh = results.map(result => result.status === "fulfilled" ? result.value : undefined);
      const connected = (i: number) => !!fresh[i + 1] && fresh[i]?.nextUrl === fresh[i + 1]!.path;
      let first = active, last = active;
      while (first > 0 && connected(first - 1)) first--;
      while (connected(last)) last++;
      const passageTop = (i: number) => main.querySelectorAll<HTMLElement>("[data-passage-url]")[i]?.getBoundingClientRect().top;
      const top = active > 0 ? passageTop(active) : undefined;
      const hasRecording = () => pages.some(page => page.groups.some(h => audio.matches(h.start, h.end)));
      const playingGroup = audio.scope() && hasRecording();
      batch(() => {
        const run = fresh.slice(first, last + 1).map((next, offset) => {
          const i = first + offset;
          if (!samePassage(pages[i], next!)) return next!;
          setPages(i, reconcile(next!, { merge: true }));
          return pages[i];
        });
        setPages(run);
        // Also cancel an in-flight recording for a range that no longer exists.
        if (playingGroup && !hasRecording()) audio.stop();
        const page = pages[active - first];
        const replaced = page !== current();
        setCurrent(page);
        if (replaced || !headings().some(h => Number(h.id) === activeId())) setActiveId(Number(page.focusHeading.id));
        if (replaced || !page.source.some(row => row.num === visibleAyah())) setVisibleAyah(undefined);
        setFailure(false);
      });
      if (top != null) window.scrollBy({ top: (passageTop(active - first) ?? top) - top, behavior: "instant" });
    } finally {
      if (generation === ticket) refreshing = false;
    }
  });
  async function extend() {
    const url = pages.at(-1)?.nextUrl, ticket = generation;
    if (!url || refreshing || busy() || pages.some((page) => page.path === url)) return;
    setBusy(true);
    setFailure(false);
    try {
      const page = await loadStudy(url, p.alias);
      if (disposed || generation !== ticket || pages.at(-1)?.nextUrl !== url) return;
      setPages(pages.length, page);
    } catch {
      if (!disposed && generation === ticket) setFailure(true);
    } finally {
      if (!disposed && generation === ticket) setBusy(false);
    }
  }
  onMount(() => {
    let frame = 0,
      lastY = scrollY;
    const header = document.querySelector(".unlocked-header");
    const resize = new ResizeObserver(() =>
      bar()?.style.setProperty(
        "--quran-study-header",
        header?.getBoundingClientRect().height + "px",
      ),
    );
    if (header) resize.observe(header);
    function scroll() {
      frame = 0;
      const nodes = [
        ...main.querySelectorAll<HTMLElement>("[data-passage-url]"),
      ];
      const index = Math.max(
        0,
        nodes.findLastIndex(
          (el) => el.getBoundingClientRect().top <= innerHeight * 0.35,
        ),
      );
      const page = pages[index];
      if (!page) return;
      if (page !== current()) {
        setCurrent(page);
        history.replaceState(history.state, "", page.path);
      }
      const visible = [
        ...nodes[index].querySelectorAll<HTMLElement>("[data-study-heading]"),
      ].filter((el) => el.getBoundingClientRect().top <= innerHeight * 0.35);
      setActiveId(
        Number(visible.at(-1)?.dataset.studyHeading || page.focusHeading.id),
      );
      if (page.address.start == null) {
        const anchor = innerHeight * 0.35;
        const group = visible.at(-1);
        const verses = group?.querySelectorAll<HTMLElement>("[data-study-ayah]");
        const verse = verses && Array.from(verses).find(el => {
          const rect = el.getBoundingClientRect();
          return rect.top <= anchor && rect.bottom >= anchor;
        });
        setVisibleAyah(verse?.dataset.studyAyah);
      }
      if (
        !failure() &&
        scrollY > lastY &&
        nodes.at(-1)!.getBoundingClientRect().bottom < innerHeight + 280
      )
        void extend();
      lastY = scrollY;
    }
    const update = () => {
      if (!frame) frame = requestAnimationFrame(scroll);
    };
    const wheel = (e: WheelEvent) => {
      if (failure()) return;
      if (
        e.deltaY > 0 &&
        main.getBoundingClientRect().bottom < innerHeight + 100
      )
        void extend();
    };
    // A route transition can mount Study before the reader has a layout box.
    if (p.initial.address.start != null && !window.location.hash) {
      const arrival = new ResizeObserver(() => {
        if (!main.getClientRects().length) return;
        arrival.disconnect();
        const { accountStudyY, ...state } = history.state || {};
        if (Number.isFinite(accountStudyY)) {
          history.replaceState(state, "");
          window.scrollTo({ top: accountStudyY, behavior: "instant" });
        } else if (!window.location.hash) scrollToHero(p.initial.path);
        lastY = scrollY;
      });
      arrival.observe(main);
      onCleanup(() => arrival.disconnect());
    }
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("wheel", wheel, { passive: true });
    onCleanup(() => {
      disposed = true;
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", update);
      window.removeEventListener("wheel", wheel);
    });
  });
  return (
    <>
      <Show when={audio.error()}>
        <p role="alert">{audio.error()}</p>
      </Show>
      <BookHeadingMenu
        navRef={setBar}
        current={activeHeading().title_en}
        items={headings()}
        activeId={activeId()}
        href={(h) => sectionHref(current(), h)}
      />
      <BookPage layout="reader" {...searchBookContext({ ...current().book, alias: p.alias }, "tafsir")}
        ref={main}
        onClick={studyHeroLinkHandler(openAyah)}
        class="quran-study-layout ux-system"
        data-reader-quran-ref={reference()}
        data-reader-quran-book={p.alias}
      >
        <PageMetadata entity={{ "@type": "CreativeWork", "@id": canonicalStudy() + "#translation", name: metadataTitle(),
          isPartOf: bookEntity(current().book, "/quran/" + encodeURIComponent(p.alias)),
          translationOfWork: quranPassage(current().chapter, metaReference()) }}
          browserTitle={browserTitle()} title={metadataTitle()} description={current().chapter.title_en + " " + metaReference() + ": " + translationExcerpt()}
          path={canonicalStudy()} previous={current().previous || undefined} next={current().next || undefined} modified={revision()} />
        <section class="col-lg">
          <h1 class="visually-hidden">{title()}</h1>
          <CommentaryBookSwitcher
            translation
            choices={choices()}
            alias={p.alias}
            title={current().book.shortName_en}
            headingsBar={bar()}
            passage={current().path}
          />
          <For each={pages}>
            {(page, i) => (
              <StudyPassage
                page={page}
                openAyah={openAyah}
                alias={p.alias}
                showSurah={
                  !i() || pages[i() - 1].address.surah !== page.address.surah
                }
              />
            )}
          </For>
          <Show when={busy()}>
            <p role="status">Loading passage…</p>
          </Show>
          <Show when={failure()}>
            <button onClick={extend}>Retry loading passage</button>
          </Show>
          <nav aria-label="Adjacent passages" class="tafsir-adjacent">
            <Show when={current().previous}>
              {(url) => <a href={url()}>← Previous</a>}
            </Show>
            <Show when={current().next}>
              {(url) => <a href={url()}>Next →</a>}
            </Show>
          </nav>
          <PageUpdated date={revision()} />
        </section>
        <SourceHeadingRail
          book={current().book}
          bookHref={"/quran/" + p.alias}
          previous={current().previousChapter}
          next={current().nextChapter}
          chapter={current().chapter}
          heading={activeHeading()}
          activeId={activeId()}
          items={headings()}
          href={(h) => sectionHref(current(), h)}
        />
      </BookPage>
    </>
  );
}

export function QuranStudyPage() {
  const loc = useLocation(),
    [preferred, setPreferred] = createSignal(defaultTranslationAlias);
  onMount(() => {
    const syncTranslation=()=>setPreferred(devicePreferences().translations?.preferredAlias || defaultTranslationAlias);
    syncTranslation();
    window.addEventListener("quran-study-dialog-closed", syncTranslation);
    onCleanup(()=>window.removeEventListener("quran-study-dialog-closed", syncTranslation));
  });
  const catalog = "/pages/quran/translations?limit=100";
  const [books, {refetch: reloadBooks}] = createResource(() => load(catalog).catch(() => undefined));
  // A stale device preference must not select a member edition for guests.
  const studyRequest = createMemo(() => {
    const path = loc.pathname;
    const work = studyAddress(path)?.work;
    if (work) return [path, work] as const;
    const alias = preferred();
    if (alias === khattabAlias && !signedInUser())
      return [path, defaultTranslationAlias] as const;
    return [path, alias] as const;
  });
  const [result, { refetch }] = createResource(
    studyRequest,
    async ([path, alias]) => {
      try {
        return { page: await loadStudy(path, alias), alias };
      } catch (e) {
        return {
          error: (e as Error).message,
          status: (e as Row).status || 503,
        };
      }
    },
  );
  onTranslationSession(() => void reloadBooks());
  // Also fill the device cache on a direct server-rendered visit.
  onMount(() => {
    void load(catalog).catch(() => {});
    void loadStudy(...studyRequest()).catch(() => {});
  });
  return (
    <Show when={result()} keyed>
      {(r) =>
        r.status === 404 || r.status === 416 ? <NotFound status={r.status}/> : r.page ? (
          <StudyReader
            initial={r.page}
            alias={r.alias!}
            books={books.latest?.items || [r.page.book]}
          />
        ) : (
          <section role="alert">
            <BrowserTitle value="Unable to open Quran study" />
            <HttpStatusCode code={r.status} />
            {r.error} <button onClick={() => refetch()}>Retry</button>
          </section>
        )
      }
    </Show>
  );
}

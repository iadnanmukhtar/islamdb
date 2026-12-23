import { pageEdition } from "../../../../shared/riwayat";
import { readingExplanation, reviewedChanges, importedChanges, uthmaniToken, type ImportedPage } from "../../../../shared/riwayah-words";
import { numberedWords } from "../../../../shared/riwayah-numbering";
import { verseScriptEnding } from "../../../../shared/verse-script";
import { ActionMenu } from "../admin/action-menu";
import { readerResource } from "../admin/reader-refresh";
import { ContentEditor } from "../admin/content-editor";
import { QuranNavigationTrigger } from "./quran-navigation-trigger";
import { createLocationBookmarks } from "../account/location-bookmark";
import type { Recall } from "../memorization/recall";
import { createPracticeAssessment } from "../memorization/practice-assessment";
import { ReviewLauncher } from "../memorization/review-launcher";
import reviewCore from "@hadithdb/quran-review-core";
import { AyahMarker, positionAyahMenu } from "./ayah-marker";
import { studyHeroLinkHandler } from "./study-hero-navigation";
import { MushafStudyDialog } from "./mushaf-study-dialog";
import { headingPath } from "./quran-study-data";
import { AyahDialog, type OpenAyahDialog } from "./ayah-dialog";
import { QuranIconPicker } from "./quran-icon-picker";
import { QuranAudioControls, useQuranAudio } from "./quran-study-audio";
import { QuranShare } from "./quran-share";
import { loadDrawerNavigation } from "./quran-navigation-data";
import { printReading } from "../reader/print-reading";
import { devicePreferences } from "../settings/preferences";
import { useLocation } from "@solidjs/router";
import { useReaderScript } from "./mushaf-reading";
import { warshPage } from "../../../../shared/warsh-mushaf";
import { FeedbackMessage } from "../../shared/feedback-message";
import { json, load } from "../../shared/data";
import {
  createUniqueId,
  createResource,
  createMemo,
  createSignal,
  createEffect,
  untrack,
  onMount,
  onCleanup,
  For,
  Show,
} from "solid-js";
import type { Row } from "../../shared/data";
import { MushafMarquee } from "./mushaf-marquee";
import { MushafQiraatDialog } from "./mushaf-qiraat";
import { createWordTranslation } from "./quran-verse-words";
import { Suspense } from "solid-js";
import { Icon } from "../../shared/icon";

export function MushafPage(p: {
  bookmark?: ReturnType<typeof createLocationBookmarks>;
  lines: Row[];
  words: Row[];
  practice: boolean;
  continuity?: boolean;
  recall?: Recall;
  showReviewFooter?: boolean;
  page: number;
  leaf?: boolean;
  openBook?: (n: number) => void;
  audioWords?: Row[];
  hideAudioControls?: boolean;
  onSelect?: (word: Row) => void;
  selectedRef?: string;
}) {
  const LocationBookmark = p.bookmark ?? createLocationBookmarks(() => true);
  const loc = useLocation();
  const audio = useQuranAudio();
  const ref = (w: Row) => w.surah + ":" + w.ayah;
  const [studyPath, setStudyPath] = createSignal<string>();
  const studyAyah = studyHeroLinkHandler(path => {
    if (dialog.open) dialog.close();
    setStudyPath(path);
  });

  const { edition, field, reading } = useReaderScript();
  const [selected, setSelected] = createSignal<Row>();
  const tip = createWordTranslation();
  createEffect(() => {
    audio.scope();
    audio.currentRef();
    audio.playing();
    tip.hide();
  });
  const [hover, setHover] = createSignal("");
  const [alias, setAlias] = createSignal("en-khattab");
  const [choices, setChoices] = createSignal<Row[]>([]);
  let loadingChoices = false;
  async function loadChoices() {
    if (loadingChoices || choices().length) return;
    loadingChoices = true;
    try {
      setChoices(await json("/reader/quran/settings/translations"));
    } catch {
      setChoices([]);
    } finally {
      loadingChoices = false;
    }
  }
  onMount(() => {
    const sync = () =>
      setAlias(
        sessionStorage.getItem("islamdb-mushaf-translation") ||
          devicePreferences().translations?.preferredAlias ||
          "en-khattab",
      );
    sync();
    window.addEventListener("islamdb-mushaf-translation", sync);
    onCleanup(() =>
      window.removeEventListener("islamdb-mushaf-translation", sync),
    );
  });
  const [practiceTranslation, setPracticeTranslation] = createSignal("");
  const translationRef = () =>
    p.continuity
      ? ""
      : p.recall?.revealed() &&
          p.words.some((w) => ref(w) === p.recall?.reference)
        ? p.recall.reference
        : practiceTranslation() ||
          (selected()
            ? ref(selected()!)
            : p.words.some((w) => ref(w) === audio.currentRef())
              ? audio.currentRef()
              : "");
  const [translation] = readerResource(
    () =>
      translationRef() &&
      "/pages/quran/" +
        encodeURIComponent(alias()) +
        "/quran:" +
        translationRef(),
    async (path) => (await load(path).catch(() => ({ items: [] }))).items?.[0],
  );
  createEffect(() => {
    const key = p.selectedRef;
    if (key)
      setSelected(p.words.find((w) => ref(w) === key && !w.is_ayah_marker));
  });
  function pick(w: Row) {
    const alreadySelected = selected() === w;
    window.dispatchEvent(new Event("islamdb-mushaf-select"));
    if (alreadySelected) return;
    setSelected(w);
    p.onSelect?.(w);
  }
  let dialog!: HTMLDialogElement;
  const [notesOpen, setNotesOpen] = createSignal(false);
  let openAyah!: OpenAyahDialog;
  const [alternate, { refetch: reloadScript }] = readerResource(
    () => {
      const refs = [...new Set(p.words.map(ref))];
      return refs.length && ["indo-pak", "warsh"].includes(edition())
        ? "/reader/quran/script/" +
            edition() +
            "?refs=" +
            encodeURIComponent(refs.join(","))
        : false;
    },
    async path => {
      const warsh = path.startsWith("/reader/quran/script/warsh?");
      try {
        const data = await json(path);
        if (!warsh) return { indoPak: data.wordsByAyah };
        const groups = new Map<string, number[]>();
        for (const word of p.words) {
          if (Number(word.is_ayah_marker)) continue;
          const key = ref(word);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push(Number(word.global_word_id));
        }
        const text = warshPage(groups, data.ayahsByRef);
        return { warsh: text };
      } catch (error) {
        if (warsh) return undefined;
        throw error;
      }
    },
  );
  const useVariants = () => reading()[1] !== "hafs";
  const passageTone = (w: Row) => (!useVariants() || edition() === "warsh") && w.passageTone === 1;
  const hasEdition = () => pageEdition(reading()[1], Number(p.page));
  const [imported, {refetch: retryImport}] = readerResource(
    () => useVariants() && hasEdition()
      ? "/reader/quran/riwayah/" + reading()[1] + "/" + p.page : false,
    async (path): Promise<ImportedPage | undefined> => {
      try { return await json(path); } catch { return undefined; }
    },
  );
  const readingChanges = createMemo(() => {
    if (!useVariants()) return {};
    const page = Number(p.page);
    const id = reading()[1];
    const words = new Map<string,string>(p.words.filter(w => !Number(w.is_ayah_marker))
      .map(w => [ref(w) + ":" + w.word, w.source_text || w.text]));
    if (page <= 2) return reviewedChanges(id, page, words);
    return imported.loading || !hasEdition() ? undefined : importedChanges(id, page, words, imported());
  });
  // The native Warsh script supplies the text independently. A missing
  // comparison page must never hide it or substitute Uthmani text.
  const readingReady = () => edition() === "warsh" || !!readingChanges();
  const displayWords = createMemo(() => numberedWords(p.words, reading()[1]));
  const warshText = () => alternate.loading ? undefined : alternate()?.warsh;
  const variant = (w: Row) => {
    const change = readingChanges()?.[ref(w) + ":" + w.word];
    if (edition() === "warsh" && (!change?.text || !warshText()?.[w.global_word_id])) return;
    return change;
  };
  const included = (w: Row) => edition() === "warsh"
    ? warshText()?.[w.global_word_id] !== "" : variant(w)?.text !== "";
  const baseToken = (w: Row, text: string) =>
    edition() === "uthmani" ? uthmaniToken(ref(w) + ":" + w.word, text) : text;
  const token = (w: Row) => edition() === "warsh"
    ? warshText()?.[w.global_word_id] ?? ""
    : variant(w)?.text || (edition() === "indo-pak" && alternate()?.indoPak?.[ref(w)]?.find((x: Row) => Number(x.word) === Number(w.word))?.text)
      || baseToken(w, w.source_text || w.text);
  // Keep the pronounced spelling for copying and accessibility. The printed
  // rasm at 81:24 carries a small vocalized ẓāʾ above the ḍād.
  const printedWord = (w: Row, text: string) =>
    Number(w.surah) === 81 && Number(w.ayah) === 24 && Number(w.word) === 5 && text.includes("ظَ")
      ? <span class="riwayah-small-zha" role="img" aria-label={text}>{text.replace("ظَ", "ض")}</span>
      : text;
  const copyText = (w: Row) => reading()[1] !== "hafs" ? token(w) : baseToken(w, w.text_alt || w.source_text || w.text);
  const [shown, setShown] = createSignal(new Set<number>());
  const [auto, setAuto] = createSignal(false);
  let leaf!: HTMLElement;
  const printLeaf = () => printReading(leaf, "Mushaf · Page " + p.page);
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  onCleanup(() => timers.forEach(clearTimeout));
  const words = () => p.words.filter((w) => !Number(w.is_ayah_marker) && included(w));
  const id = (w: Row) => Number(w.global_word_id);
  const [navigation] = createResource(loadDrawerNavigation);
  const firstSurah = () =>
    navigation()?.surahs.find((s) => s.num === Number(words()[0]?.surah));
  const firstJuz = () => {
    const word = words()[0];
    if (!word) return;
    return navigation()
      ?.juz.filter((j) => {
        const [surah, ayah] = j.ref.split(":").map(Number);
        return (
          surah < word.surah ||
          (surah === Number(word.surah) && ayah <= word.ayah)
        );
      })
      .at(-1);
  };
  const [headings] = readerResource(
    () => !p.practice && [...new Set(p.words.map((w) => w.surah))].join(","),
    async (key) => {
      const outlines = await Promise.all(
        key.split(",").map((s) => load("/reader/quran/study-outline/" + s)),
      );
      const refs = new Set(p.words.map(ref));
      return outlines
        .flatMap((o) => o.headings as Row[])
        .filter((h) =>
          refs.has(
            Number(h.h1) + ":" + Math.max(1, Number(h.start.split(":")[1])),
          ),
        );
    },
  );
  const audioWords = () => p.audioWords ?? p.words;
  const [focusRef, setFocusRef] = createSignal(
    new URLSearchParams(loc.search).get("ayah") ||
      new URLSearchParams(loc.search).get("learningRef"),
  );
  const assessment =
    p.practice && !p.continuity
      ? createPracticeAssessment(
          p.page,
          [...new Set(p.words.map(ref))],
          p.lines
            .filter((l) => !p.recall && l.line_type === "surah_name")
            .map((l) => Number(l.surah_number)),
        )
      : undefined;
  const Picker = assessment?.Picker || (() => null),
    Footer = assessment?.Footer || (() => null);
  const [markerRef, setMarkerRef] = createSignal("");
  const markerMenuId = "quran-practice-ayah-" + createUniqueId();
  const [menuOpen, setMenuOpen] = createSignal(false);
  let markerMenu!: HTMLDivElement,
    markerAnchor!: HTMLButtonElement,
    openPassage!: () => void;
  const markerWords = () => words().filter((w) => ref(w) === markerRef());
  const markerVisible = () => markerWords().every(visible);
  const markerState = () => assessment?.record(markerRef())?.lifecycle_state;
  const stateChoices = () =>
    markerState() === "later"
      ? reviewCore.INITIAL_ASSESSMENT_STAGES
      : [
          { state: "core", label: "Easy" },
          { state: "suspended", label: "Pause learning" },
          { state: "later", label: "Learn later" },
        ];
  function closeMarkerMenu() {
    markerMenu.hidePopover();
    markerAnchor.focus({ preventScroll: true });
  }
  function revealPracticeAyah(reference: string, reveal: boolean) {
    window.dispatchEvent(
      new CustomEvent("islamdb-practice-ayah", {
        detail: { reference, reveal },
      }),
    );
  }
  onMount(() => {
    if (!p.practice || p.continuity) return;
    const change = (event: Event) => {
      const { reference, reveal } = (event as CustomEvent).detail;
      const items = words().filter((w) => ref(w) === reference);
      if (items.length) {
        toggle(items, reveal);
        setPracticeTranslation(
          reveal && markerRef() === reference ? reference : "",
        );
      }
    };
    window.addEventListener("islamdb-practice-ayah", change);
    onCleanup(() =>
      window.removeEventListener("islamdb-practice-ayah", change),
    );
  });
  createEffect(() => {
    if (!menuOpen()) return;
    const position = () => positionAyahMenu(markerMenu, markerAnchor);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    onCleanup(() => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    });
  });
  const visible = (w: Row) =>
    p.continuity ||
    shown().has(id(w)) ||
    (p.recall?.revealed() && p.recall.targets().includes(ref(w)));
  createEffect(() => {
    if (p.recall)
      toggle(
        words().filter((w) => p.recall!.context(ref(w))),
        true,
      );
  });
  onMount(() => {
    if (p.leaf || !focusRef()) return;
    const target = leaf.querySelector<HTMLElement>(
      '[data-ayah="' + CSS.escape(focusRef()!) + '"]',
    );
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      const rect = target.getBoundingClientRect();
      if (rect.bottom > innerHeight || rect.top < 0)
        window.scrollBy({
          top: rect.top + rect.height / 2 - innerHeight * 0.4,
          behavior: "instant",
        });
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  function clearArrival() {
    if (!focusRef()) return;
    setFocusRef(null);
    const url = new URL(location.href);
    if (!p.leaf && url.searchParams.has("ayah")) {
      url.searchParams.delete("ayah");
      history.replaceState(history.state, "", url);
    }
  }
  const highlighted = (w: Row) =>
    audio.currentRef() ? audio.currentRef() === ref(w) :
    focusRef() === ref(w) ||
    (selected() && ref(selected()!) === ref(w));
  function passages() {
    return (
      <Show when={headings()?.length}>
        <nav
          class="quran-mushaf-passages"
          lang="en"
          dir="ltr"
          aria-label={"Passages on page " + p.page}
        >
          <For each={headings()}>
            {(h) => (
              <span classList={{ "quran-mushaf-passage-title": h.level === 2 }}>
                {!p.leaf &&
                  (h.level === 2
                    ? Number(h.h1) + "." + Number(h.h2)
                    : h.start) + " "}
                <a href={"/quran/" + headingPath(h)}>
                  {h.title_en || h.title}
                </a>
              </span>
            )}
          </For>
        </nav>
      </Show>
    );
  }
  onMount(() => {
    if (!p.practice) {
      const clear = () => {
        setSelected(undefined);
        clearArrival();
        tip.hide();
      };
      function outside(e: PointerEvent) {
        if (
          !(e.target as Element).closest(
            ".quran-mushaf-word,.quran-word-translation,.ayah-marker,.quran-mushaf-marquee,.quran-mushaf-header,.reading-dock,.ui-dialog,.offcanvas",
          )
        )
          clear();
      }
      document.addEventListener("pointerdown", outside, true);
      onCleanup(() =>
        document.removeEventListener("pointerdown", outside, true),
      );
      createEffect(() => {
        const playingRef = audio.currentRef();
        const word = untrack(selected);
        if (playingRef && word && ref(word) !== playingRef && !dialog.open)
          setSelected(undefined);
      });
      window.addEventListener("islamdb-mushaf-select", clear);
      onCleanup(() =>
        window.removeEventListener("islamdb-mushaf-select", clear),
      );
    }
    let frame = 0,
      active = true;
    function fit() {
      for (const line of leaf.querySelectorAll<HTMLElement>(
        ".quran-mushaf-ayah-line",
      )) {
        line.style.removeProperty("font-size");
        const size = parseFloat(getComputedStyle(line).fontSize);
        const required =
          Array.from(line.children).reduce(
            (n, c) => n + c.getBoundingClientRect().width,
            0,
          ) +
          Math.max(0, line.children.length - 1) *
            parseFloat(getComputedStyle(line).columnGap);
        if (required > line.clientWidth && line.clientWidth)
          line.style.fontSize =
            ((size * line.clientWidth) / required) * 0.985 + "px";
      }
    }
    function highlight() {
      for (const line of leaf.querySelectorAll<HTMLElement>(
        ".quran-mushaf-ayah-line",
      )) {
        const active = line.querySelectorAll<HTMLElement>(
          ".quran-study-selected",
        );
        if (!active.length) {
          line.style.removeProperty("--highlight-width");
          continue;
        }
        const first = active[0].getBoundingClientRect(),
          last = active[active.length - 1].getBoundingClientRect();
        line.style.setProperty(
          "--highlight-left",
          last.left - line.getBoundingClientRect().left + "px",
        );
        line.style.setProperty(
          "--highlight-width",
          first.right - last.left + "px",
        );
      }
    }
    createEffect(() => {
      selected();
      audio.currentRef();
      focusRef();
      queueMicrotask(highlight);
    });
    function schedule() {
      if (active) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          fit();
          highlight();
        });
      }
    }
    const observer = new ResizeObserver(schedule);
    observer.observe(leaf);
    void document.fonts.ready.then(schedule);
    document.fonts.addEventListener("loadingdone", schedule);
    onCleanup(() =>
      document.fonts.removeEventListener("loadingdone", schedule),
    );
    createEffect(() => {
      alternate();
      schedule();
    });
    onCleanup(() => {
      active = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
    });
  });
  const sameAyah = (a: Row, b: Row) => a.surah === b.surah && a.ayah === b.ayah;
  function toggle(items: Row[], visible: boolean) {
    const next = new Set(untrack(shown));
    for (const w of items) {
      clearTimeout(timers.get(id(w)));
      timers.delete(id(w));
      if (visible) next.add(id(w));
      else next.delete(id(w));
    }
    setShown(next);
  }
  function tap(w: Row, button: HTMLElement) {
    p.onSelect?.(w);
    setPracticeTranslation("");
    if (p.recall && visible(w)) {
      if (w.source_meaning_en || w.meaning_en)
        tip.preview(button, w.source_meaning_en || w.meaning_en, 0);
      return;
    }
    const reveal = !shown().has(id(w));
    if (reveal && (w.source_meaning_en || w.meaning_en))
      tip.preview(button, w.source_meaning_en || w.meaning_en, 0);
    else tip.hide();
    toggle([w], reveal);
    if (reveal && auto())
      timers.set(
        id(w),
        setTimeout(() => {
          toggle([w], false);
          if (tip.target() === button) tip.hide();
        }, 2000),
      );
  }
  function turn(reveal: boolean) {
    const pageWords = words();
    const start = pageWords.findIndex((w) => ref(w) === focusRef());
    const ordered =
      start > 0
        ? [...pageWords.slice(start), ...pageWords.slice(0, start)]
        : pageWords;
    const eligible = ordered.filter((w) => shown().has(id(w)) !== reveal);
    const chosen = reveal ? eligible[0] : eligible.at(-1);
    if (chosen) {
      p.onSelect?.(chosen);
      setPracticeTranslation(reveal ? ref(chosen) : "");
    }
    if (chosen)
      toggle(
        words().filter((w) => sameAyah(w, chosen)),
        reveal,
      );
  }
  const allWordsVisible = () => shown().size === words().length;
  const Tools = () => (
    <div class="quran-practice-tools">
      <button
        aria-label={
          allWordsVisible() ? "Hide all words" : "View all words"
        }
        aria-pressed={allWordsVisible()}
        onClick={() => {
          setPracticeTranslation("");
          toggle(words(), !allWordsVisible());
        }}
      >
        <Icon name={allWordsVisible() ? "eye-slash" : "eye"} />
      </button>
      <button
        aria-label="Auto-hide clicked words"
        aria-pressed={auto()}
        onClick={() => {
          setAuto(!auto());
          if (!auto()) {
            timers.forEach(clearTimeout);
            timers.clear();
          }
        }}
      >
        <Icon name="clock-history" />
      </button>
      <button aria-label="Hide one ayah" onClick={() => turn(false)}>
        <Icon name="dash" />
      </button>
      <button aria-label="Reveal one ayah" onClick={() => turn(true)}>
        <Icon name="plus" />
      </button>
    </div>
  );
  return (
    <>
      <article
        ref={leaf}
        data-mushaf-page={p.continuity ? undefined : p.page}
        class="mushaf"
        classList={{
          "quran-mushaf-sheet": true,
          "quran-mushaf-even": p.page % 2 === 0,
        }}
        data-riwayah={reading()[1]}
        data-script={edition()}
        dir="rtl"
        lang="ar"
        aria-label={"Mushaf page " + p.page}
      >
        <Show when={p.continuity}>
          <div class="mudhakkir-continuity-label" lang="en" dir="ltr">
            Previous page
          </div>
        </Show>
        <header
          hidden={p.continuity}
          class="mushaf-navigation-meta quran-mushaf-header"
          dir="ltr"
          lang="en"
        >
          <div class="quran-mushaf-tools">
            <Show when={p.practice}>
              <Tools />
            </Show>
            <Show when={!p.practice}>
              <LocationBookmark
                location={{ page: p.page }}
                label={"Bookmark Mushaf page " + p.page}
              />
            </Show>
            <Show when={!p.practice}>
              <button
                aria-label="Search Quran"
                onClick={() =>
                  window.dispatchEvent(new Event("islamdb-search-quran"))
                }
              >
                <Icon name="search" />
              </button>
              <Show when={!p.hideAudioControls && audioWords().length}>
                <QuranIconPicker icon="translate" label="Choose translation" value={alias()}
                  load={loadChoices} onChange={value => {
                    sessionStorage.setItem("islamdb-mushaf-translation", value);
                    window.dispatchEvent(new Event("islamdb-mushaf-translation"));
                  }}>
                  <Show
                    when={choices()?.length}
                    fallback={<option value={alias()}>{alias()}</option>}
                  >
                    <For each={choices()}>
                      {(row) => (
                        <option
                          selected={row.alias === alias()}
                          value={row.alias}
                        >
                          {row.shortName_en || row.name_en || row.alias}
                        </option>
                      )}
                    </For>
                  </Show>
                </QuranIconPicker>
              </Show>
              <Show when={!p.hideAudioControls && audioWords().length}>
                <QuranAudioControls
                  from={ref(audioWords()[0])}
                  to={ref(audioWords().at(-1)!)}
                  placement="mushaf"
                  label={p.leaf ? "spread" : "page"}
                  containsAyah={key => audioWords().some(w => ref(w) === key)}
                />
              </Show>
              <button
                type="button"
                class="fw-normal"
                title="Qira’at notes"
                aria-label={"10 Qira’at notes for page " + p.page}
                aria-haspopup="dialog"
                onClick={() => setNotesOpen(true)}
              >10</button>
            </Show>
          </div>
          <div class="quran-mushaf-meta">
            <Show when={firstJuz()}>
              {(j) => (
                <QuranNavigationTrigger
                  class="quran-mushaf-navigation-label"
                  tab="juz"
                  page={p.page}
                  juz={j().num}
                  label={"Choose a Juz. Current Juz " + j().num + "."}
                >
                  Juz {j().num}
                </QuranNavigationTrigger>
              )}
            </Show>
            ·{" "}
            <Show when={firstSurah()}>
              {(s) => (
                <QuranNavigationTrigger
                  class="quran-mushaf-navigation-label"
                  tab="surah"
                  page={p.page}
                  surah={s().num}
                  label={"Choose a Surah. Current Surah " + s().num + "."}
                >
                  <span lang="ar">سُورَةُ {s().arabic}</span> · {s().num}
                </QuranNavigationTrigger>
              )}
            </Show>
            <Show when={p.openBook}>
              <button
                class="quran-mushaf-opener"
                aria-label="Open full-screen book"
                aria-haspopup="dialog"
                onClick={() => p.openBook?.(p.page)}
              >
                <Icon name="book" />
              </button>
            </Show>
          </div>
        </header>
        <Show when={edition() === "warsh" && !warshText()}>
          <div dir="ltr" lang="en">
            <FeedbackMessage error={!alternate.loading}
              message={alternate.loading ? "Loading Warsh…" : "Warsh text unavailable for this page."}
              retry={alternate.loading ? undefined : () => reloadScript()} />
          </div>
        </Show>
        <Show when={!readingReady()}>
          <div dir="ltr" lang="en" role="status" class="riwayah-info">
            <Show when={hasEdition() && (imported.loading || !imported())}
              fallback={<>{reading()[2]} in Uthmani is unavailable on this page.
                {reading()[1] === "warsh" ? " Choose the Warsh script for the full Mushaf." : ""}</>}>
              <FeedbackMessage error={!imported.loading}
                message={imported.loading ? "Loading " + reading()[2] + "…" : "Unable to load this reading."}
                retry={imported.loading ? undefined : () => retryImport()} />
            </Show>
          </div>
        </Show>
        <For each={readingReady() ? p.lines : []}>
          {(line) => (
            <div
              class="quran-mushaf-line"
              data-mushaf-line-ref={
                p.words.find((w) => id(w) === line.first_word_id) &&
                ref(p.words.find((w) => id(w) === line.first_word_id)!)
              }
              classList={{
                "surah-header": line.line_type === "surah_name",
                "quran-mushaf-ayah-line": line.line_type === "ayah",
                "quran-mushaf-centered": !!Number(line.is_centered),
              }}
            >
              {line.line_type === "surah_name" ? (
                <img
                  alt={"سورة " + line.surah_number}
                  src={
                    "/static/img/quran/surah-header/names/" +
                    Number(line.surah_number) +
                    ".svg"
                  }
                />
              ) : line.line_type === "basmallah" ? (
                <img
                  class="quran-mushaf-basmala"
                  src="/static/img/quran/surah-header/basmala.svg"
                  alt="بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ"
                />
              ) : (
                ""
              )}
              <Show
                when={
                  assessment && !p.recall && line.line_type === "surah_name"
                }
              >
                <Picker surah={Number(line.surah_number)} />
              </Show>
              <For
                each={displayWords().filter(
                  (w) =>
                    id(w) >= line.first_word_id && id(w) <= line.last_word_id && (Number(w.is_ayah_marker) || included(w)),
                )}
              >
                {(w) => {
                  const marker = !!Number(w.is_ayah_marker);
                  const label = () =>
                    marker
                      ? verseScriptEnding(Number(w.displayAyah ?? w.ayah), edition() === "warsh" ? "body_warsh" : "body")
                      : token(w);
                  return (
                    <>
                      <Show
                        when={p.practice}
                        fallback={
                          marker ? (
                            p.leaf ? (
                              <button
                                data-ayah={ref(w)}
                                classList={{
                                  "quran-mushaf-tone": passageTone(w),
                                  "quran-study-selected": highlighted(w),
                                  "quran-mushaf-hover": hover() === ref(w),
                                }}
                                class="quran-mushaf-word"
                                onClick={() => pick(w)}
                              >
                                {label()}
                              </button>
                            ) : (
                              <span
                                data-ayah={ref(w)}
                                classList={{
                                  "quran-mushaf-tone": passageTone(w),
                                  "quran-study-selected": highlighted(w),
                                }}
                              >
                                <AyahMarker
                                  openDialog={(r, v) => openAyah(r, v)}
                                  onStudy={studyAyah}
                                  onSelect={(caret) => {
                                    if (!caret) pick(w);
                                  }}
                                  reference={ref(w)}
                                  ending={label()}
                                  href={"/quran:" + ref(w)}
                                />
                              </span>
                            )
                          ) : (
                            <button
                              data-ayah={ref(w)}
                              classList={{
                                "quran-mushaf-tone": passageTone(w),
                                "quran-mushaf-juz": !!w.juzStart,
                                "quran-mushaf-juz-first": !!w.juzFirst,
                                "quran-study-selected": highlighted(w),
                                "quran-mushaf-hover": hover() === ref(w),
                              }}
                              data-riwayah-layer={variant(w)?.layer}
                              title={readingExplanation(reading()[2], baseToken(w, w.source_text || w.text), variant(w))}
                              data-quran-copy={copyText(w)}
                              onPointerEnter={(e) => {
                                setHover(ref(w));
                                if (
                                  e.pointerType !== "touch" &&
                                  (w.source_meaning_en || w.meaning_en)
                                )
                                  tip.preview(
                                    e.currentTarget,
                                    w.source_meaning_en || w.meaning_en,
                                  );
                              }}
                              onPointerLeave={() => {
                                setHover("");
                                tip.leave();
                              }}
                              onFocus={(e) => {
                                if (e.currentTarget.matches(":focus-visible") && (w.source_meaning_en || w.meaning_en))
                                  tip.preview(
                                    e.currentTarget,
                                    w.source_meaning_en || w.meaning_en,
                                  );
                              }}
                              onBlur={tip.leave}
                              data-dictionary-word={w.dictionary_word || w.text || w.source_text}
                              data-dictionary-path={w.dictionary_url}
                              class="quran-mushaf-word quran-practice-word"
                              aria-label={"Select word in Quran " + ref(w)}
                              onClick={(e) => {
                                const hide = tip.target() === e.currentTarget;
                                pick(w);
                                if (
                                  !hide &&
                                  (w.source_meaning_en || w.meaning_en)
                                )
                                  tip.preview(
                                    e.currentTarget,
                                    w.source_meaning_en || w.meaning_en,
                                    0,
                                  );
                              }}
                            >
                              {printedWord(w, label())}
                            </button>
                          )
                        }
                      >
                        <Show
                          when={!p.continuity}
                          fallback={<span data-riwayah-layer={variant(w)?.layer} data-quran-copy={marker ? undefined : copyText(w)}>{printedWord(w, label())}</span>}
                        >
                          <Show
                            when={!marker}
                            fallback={
                              <span
                                class="ayah-marker quran-practice-marker"
                                data-ayah={ref(w)}
                              >
                                <button
                                  class="quran-practice-word"
                                  classList={{
                                    "quran-mushaf-tone": passageTone(w),
                                  }}
                                  aria-label={"Toggle ayah " + ref(w)}
                                  onClick={() => {
                                    const items = words().filter((a) =>
                                      sameAyah(a, w),
                                    );
                                    const reveal = items.some(
                                      (a) => !visible(a),
                                    );
                                    toggle(items, reveal);
                                    setPracticeTranslation(
                                      reveal ? ref(w) : "",
                                    );
                                    p.onSelect?.(w);
                                  }}
                                >
                                  {label()}
                                </button>
                                <Show
                                  when={assessment?.record(ref(w)) || p.recall}
                                >
                                  <button
                                    class="ayah-marker-caret"
                                    aria-haspopup="menu"
                                    aria-controls={markerMenuId}
                                    aria-expanded={
                                      menuOpen() && markerRef() === ref(w)
                                    }
                                    disabled={assessment?.busy()}
                                    aria-label={
                                      "Memorization actions for Quran " +
                                      ref(w) +
                                      (assessment?.record(ref(w))
                                        ? ". Current state: " +
                                          reviewCore.LIFECYCLE_STATE_LABELS[
                                            assessment.record(ref(w))!
                                              .lifecycle_state
                                          ]
                                        : "")
                                    }
                                    popovertarget={markerMenuId}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      if (
                                        markerAnchor === e.currentTarget &&
                                        markerMenu.matches(":popover-open")
                                      ) {
                                        closeMarkerMenu();
                                        return;
                                      }
                                      markerAnchor = e.currentTarget;
                                      setMarkerRef(ref(w));
                                      markerMenu.showPopover();
                                      positionAyahMenu(
                                        markerMenu,
                                        markerAnchor,
                                      );
                                      if (e.detail === 0)
                                        requestAnimationFrame(() => {
                                          if (
                                            markerMenu.matches(":popover-open")
                                          )
                                            (
                                              markerMenu.querySelector<HTMLElement>(
                                                '[aria-checked="true"]',
                                              ) ||
                                              markerMenu.querySelector<HTMLElement>(
                                                '[role="menuitemradio"]',
                                              ) ||
                                              markerMenu.querySelector("button")
                                            )?.focus();
                                        });
                                    }}
                                  >
                                    <Icon name="caret-down-square-fill" />
                                  </button>
                                </Show>
                              </span>
                            }
                          >
                            <button
                              data-ayah={ref(w)}
                              class="quran-practice-word"
                              data-dictionary-word={w.dictionary_word || w.text || w.source_text}
                              data-dictionary-path={w.dictionary_url}
                              data-riwayah-layer={visible(w) ? variant(w)?.layer : undefined}
                              data-quran-copy={visible(w) ? copyText(w) : undefined}
                              data-memorization-state={assessment?.record(ref(w))?.lifecycle_state}
                              classList={{
                                concealed: !marker && !visible(w),
                                "mudhakkir-learning-target":
                                  p.practice && focusRef() === ref(w),
                                "mudhakkir-target": p.recall
                                  ?.targets()
                                  .includes(ref(w)),
                                "quran-mushaf-tone": passageTone(w),
                              }}
                              aria-label={
                                marker
                                  ? "Toggle ayah " + w.surah + ":" + w.ayah
                                  : visible(w)
                                    ? label()
                                    : "Reveal word " + w.word
                              }
                              onClick={(e) => {
                                tap(w, e.currentTarget);
                              }}
                            >
                              {printedWord(w, label())}
                            </button>
                          </Show>
                        </Show>
                      </Show>{" "}
                    </>
                  );
                }}
              </For>
            </div>
          )}
        </For>
        <Show when={!p.leaf && !p.practice && readingReady()}>{passages()}</Show>
        <Show when={p.practice && !p.continuity}>
          <footer class="quran-practice-footer" dir="ltr" lang="en">
            <Tools />
            <Show
              when={!p.recall}
              fallback={<span role="status">{assessment?.message()}</span>}
            >
              <Footer />
            </Show>
            <Show when={p.showReviewFooter}>{p.recall?.Controls()}</Show>
          </footer>
        </Show>
        <div hidden={p.continuity} class="quran-mushaf-page-number">
          <QuranNavigationTrigger
            class="quran-mushaf-navigation-label"
            page={p.page}
            tab="page"
            label={"Choose a Mushaf page. Current page " + p.page + "."}
          >
            {p.page}
          </QuranNavigationTrigger>
        </div>
      </article>
      <Show when={p.practice && !p.continuity}>
        <div
          ref={markerMenu}
          id={markerMenuId}
          popover="auto"
          role="menu"
          class="ayah-marker-menu quran-practice-ayah-menu"
          dir="ltr"
          lang="en"
          aria-label={"Memorization actions for Quran " + markerRef()}
          on:beforetoggle={(e) => {
            if (e.newState === "open")
              queueMicrotask(() => {
                if (markerMenu.matches(":popover-open"))
                  positionAyahMenu(markerMenu, markerAnchor);
              });
          }}
          on:toggle={() => setMenuOpen(markerMenu.matches(":popover-open"))}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              closeMarkerMenu();
              return;
            }
            if (e.key === "Tab") {
              markerMenu.hidePopover();
              return;
            }
            const items = Array.from(markerMenu.querySelectorAll("button")),
              i = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = (
              {
                Home: 0,
                End: items.length - 1,
                ArrowDown: (i + 1) % items.length,
                ArrowUp: (i - 1 + items.length) % items.length,
              } as Record<string, number>
            )[e.key];
            if (next !== undefined) {
              e.preventDefault();
              items[next].focus();
            }
          }}
        >
          <button
            role="menuitem"
            onClick={() => {
              closeMarkerMenu();
              revealPracticeAyah(markerRef(), true);
              void audio.start(markerRef(), markerRef());
            }}
          >
            <Icon name="play" /> Play
          </button>
          <Show when={!p.recall}>
            <button
              role="menuitem"
              class="quran-practice-visibility"
              onClick={() => {
                closeMarkerMenu();
                revealPracticeAyah(markerRef(), !markerVisible());
              }}
            >
              <Icon name={markerVisible() ? "eye-slash" : "eye"} />{" "}
              {markerVisible() ? "Hide" : "Reveal"}
            </button>
          </Show>
          <button
            role="menuitem"
            aria-haspopup="dialog"
            onClick={() => {
              closeMarkerMenu();
              openPassage();
            }}
          >
            <Icon name="arrow-repeat" /> Mudhakkir
          </button>
          <Show when={markerState()}>
            <For each={stateChoices()}>
              {(choice) => (
                <button
                  role="menuitemradio"
                  aria-checked={choice.state === markerState()}
                  onClick={() => {
                    closeMarkerMenu();
                    if (choice.state !== markerState())
                      void assessment?.saveAyah(markerRef(), choice.state);
                  }}
                >
                  <span
                    aria-hidden="true"
                    class={
                      "quran-practice-state-dot mudhakkir-stage-" + choice.state
                    }
                  />
                  {choice.label}
                </button>
              )}
            </For>
          </Show>
        </div>
        <ReviewLauncher
          mode="passage"
          reference={markerRef()}
          label="Mudhakkir"
          bindOpen={(fn) => (openPassage = fn)}
        />
      </Show>
      <Show when={p.leaf}>{passages()}</Show>
      <Show when={studyPath()} keyed>
        {path => <MushafStudyDialog path={path} alias={alias()} onClose={() => setStudyPath(undefined)}/>}
      </Show>
      <Show when={notesOpen()}>
        <MushafQiraatDialog page={p.page} references={[...new Set(words().map(ref))]} onClose={() => setNotesOpen(false)} />
      </Show>
      <Show when={!p.practice && !p.leaf}>
        <AyahDialog
          markerOnly
          translationAlias={alias()}
          bindOpen={(fn) => (openAyah = fn)}
          refNum={ref(p.words[0])}
        />
      </Show>
      <tip.Tooltip />
      <Suspense>
        <Show when={translationRef() && translation()} keyed>
          {(entry) => (
            <MushafMarquee
              entry={entry}
              reference={translationRef()}
              details={selected() ? () => dialog.showModal() : undefined}
              reciter={
                audio.currentRef() === translationRef()
                  ? audio.reciter()
                  : undefined
              }
              paused={!p.recall?.revealed() && !selected() && !audio.playing()}
              speed={audio.speed()}
            />
          )}
        </Show>
      </Suspense>
      <dialog
        class="ui-dialog ui-detail-dialog"
        ref={dialog}
        onClose={() => {
          setSelected(undefined);
        }}
      >
        <button aria-label="Close" onClick={() => dialog.close()}>
          <Icon name="x-lg" />
        </button>
        <Show when={selected()}>
          {(w) => (
            <>
              <h2>Quran {ref(w())}</h2>
              <p dir="rtl" lang="ar">
                <span data-riwayah-layer={variant(w())?.layer}>{printedWord(w(), token(w()))}</span>
              </p>
              <p>{w().source_meaning_en || w().meaning_en}</p>
              <ActionMenu label="Ayah actions">
              <ContentEditor kind="ayah" id={w().verseId} label={"ayah " + ref(w())}/>
              <Show when={translationRef()===ref(w())}><ContentEditor kind="commentary" id={translation()?.id} label="translation"/></Show>
              </ActionMenu>
              <div class="ui-toolbar d-flex flex-wrap align-items-center">
                <button
                  onClick={() => {
                    if (audio.currentRef() === ref(w()) && audio.playing())
                      audio.stop();
                    else void audio.start(ref(w()), ref(w()));
                  }}
                >
                  {audio.currentRef() === ref(w()) && audio.playing()
                    ? "Stop"
                    : "Play selected ayah"}
                </button>
                <QuranShare
                  print={printLeaf}
                  reference={ref(w())}
                  scriptField={field()}
                />
                <a href={"/quran:" + ref(w())} aria-haspopup="dialog" onClick={studyAyah}>Study by ayah</a>
                <a
                  href={
                    "/notebook?cite=" + encodeURIComponent("/quran:" + ref(w()))
                  }
                >
                  Note
                </a>
                <a href={"/quran/translations/quran:" + ref(w())}>
                  Translations
                </a>
                <a href={"/quran/tafsir/mokhtasar/quran:" + ref(w())}>Tafsir</a>
              </div>
            </>
          )}
        </Show>
      </dialog>
    </>
  );
}

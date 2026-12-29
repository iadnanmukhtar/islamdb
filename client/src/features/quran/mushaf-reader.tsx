import { ayahTitleRange } from "../../shared/browser-title";
import { signedInUser } from "../account/google-sign-in";
import { historyFor } from "../account/reader-history";
import { ComparisonPage } from "./mushaf-comparison";
import { quranWork } from "../../shared/structured-data";
import { PageMetadata } from "../../shared/page-metadata";
import { BookPage } from "../reader/book-page";
import {
  createEffect,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  Suspense,
  untrack,
} from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { createLocationBookmarks } from "../account/location-bookmark";
import { auth, json, load, type Row } from "../../shared/data";
import { SourceHeadingRail } from "../reader/source-heading-rail";
import { publishBookPagination } from "../reader/book-pagination";
import { ayahNumber, headingPath } from "./quran-study-data";
import { MushafPage } from "./mushaf-practice";
import { revealRecitedAyah } from "./recited-ayah-scroll";
import { followMushafAudio } from "./mushaf-audio-page";
import { useQuranAudio } from "./quran-study-audio";
import { canonicalizeMushafScript, mushafSearch, useReaderScript } from "./mushaf-reading";
import { MushafBook } from "./mushaf-book";
import { createRecall } from "../memorization/recall";
import { ReviewLauncher } from "../memorization/review-launcher";

import "./mushaf-reader.css";
import "../memorization/practice.css";

export function MushafReader(p: { initial: Row }) {
  const bookmark = createLocationBookmarks(() => true);
  const loc = useLocation();
  const go = useNavigate();
  const params = new URLSearchParams(loc.search);
  const reviewRef = params.get("review") || params.get("reviewRef");
  const recall =
    reviewRef && /^\d+:\d+$/.test(reviewRef)
      ? createRecall(reviewRef, preparePassage)
      : undefined;
  const practice = params.has("memorize") || !!recall;
  const focus =
    reviewRef || params.get("learningRef") || params.get("ayah")?.split("-")[0];
  const first = p.initial.words[0],
    last = p.initial.words.at(-1);
  const title = recall
    ? "Mudhakkir " + reviewRef + " | Mushaf page " + p.initial.page
    : "Quran practice page " +
      p.initial.page +
      " | Ayat " +
      first.surah +
      ":" +
      first.ayah +
      "–" +
      last.surah +
      ":" +
      last.ayah;
  const [previous] = createResource(
    () => !!recall && p.initial.page > 1 && p.initial.page - 1,
    (n) => load("/pages/quran/page/" + n),
  );
  async function preparePassage(refs: string[]) {
    const lastRef = refs.at(-1);
    if (
      !lastRef ||
      pages().some((sheet) =>
        sheet.words.some((w: Row) => w.surah + ":" + w.ayah === lastRef),
      )
    )
      return;
    const { page: end } = await json(
      "/reader/quran/page-for-ref/" + lastRef.replace(":", "/"),
    );
    for (let n = Number(pages().at(-1)!.page) + 1; n <= end; n++) {
      const sheet = await load("/pages/quran/page/" + n);
      setPages((previous) => [...previous, sheet]);
    }
  }
  const suffix = () => {
    const query = new URLSearchParams(mushafSearch(loc.search));
    if (query.get("script") === "uthmani") query.delete("script");
    query.delete("ayah");
    query.delete("learningRef");
    return query.size ? "?" + query : "";
  };
  const [pages, setPages] = createSignal([p.initial]);
  const [active, setActive] = createSignal(
    p.initial.words.find((w: Row) => w.surah + ":" + w.ayah === focus) ||
      p.initial.words[0],
  );
  const [book, setBook] = createSignal(0);
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let sentinel!: HTMLDivElement, root!: HTMLElement;
  createEffect(() => {
    if (!recall?.ready() || previous.loading) return;
    const frame = requestAnimationFrame(() => {
      root.querySelector<HTMLElement>(
        '.quran-practice-word[data-ayah="' + recall.reference + '"]',
      )?.scrollIntoView({ block: "center", behavior: "instant" });
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
  const [outline] = createResource(
    () => active().surah,
    (s) => load("/reader/quran/study-outline/" + s),
  );
  const heading = () =>
    outline()
      ?.headings.filter(
        (h: Row) =>
          ayahNumber(h.start) <= active().ayah &&
          ayahNumber(h.end) >= active().ayah,
      )
      .at(-1);
  const [currentPage, setCurrentPage] = createSignal(Number(p.initial.page));
  const [spreadSheet, setSpreadSheet] = createSignal<Row>();
  const { reading, readingName } = useReaderScript();
  const metadataPage = () => book() ? spreadSheet()?.page || currentPage() : currentPage();
  const readingTitle = () => reading()[1] === "hafs" ? "" : " | " + readingName();
  const pageRange = () => {
    const words = (book() && spreadSheet() || pages().find(sheet => Number(sheet.page) === currentPage()))?.words;
    if (!words?.length) return "";
    const first = words[0], last = words.at(-1);
    return first.surah + ":" + first.ayah + "-" + last.surah + ":" + last.ayah;
  };
  let rememberedPage = 0;
  let rememberedOwner: string | undefined;
  function rememberPage(page: number) {
    const uid = auth()?.uid;
    if (practice || (page === rememberedPage && uid === rememberedOwner)) return;
    void historyFor(uid, { page });
    rememberedOwner = uid;
    rememberedPage = page;
  }
  function syncAddress(page: number) {
    if (!/^\/quran\/page\/\d+$/.test(window.location.pathname)) return;
    rememberPage(page);
    const url = new URL(window.location.href);
    const pathname = "/quran/page/" + page;
    if (url.pathname === pathname) return;
    url.pathname = pathname;
    url.searchParams.delete("ayah");
    url.searchParams.delete("learningRef");
    url.hash = "";
    history.replaceState(history.state, "", url);
  }
  function navigatePage(destination: string, replace = false) {
    const number = Number(
      new URL(destination, location.href).pathname.split("/").pop(),
    );
    const sheet = root.querySelector<HTMLElement>(
      `article[data-mushaf-page="${number}"]`,
    );
    if (sheet) {
      sheet.scrollIntoView({ block: "start" });
      setCurrentPage(number);
      syncAddress(number);
    } else {
      go(destination, { replace });
    }
  }
  publishBookPagination(() => ({
    navigate: navigatePage,
    mushafLocation: {
      page: currentPage(),
      search: mushafSearch(loc.search),
      reference: active().surah + ":" + active().ayah,
    },
    previous:
      !recall && currentPage() > 1
        ? "/quran/page/" + (currentPage() - 1) + suffix()
        : undefined,
    next:
      !recall && currentPage() < 604
        ? "/quran/page/" + (currentPage() + 1) + suffix()
        : undefined,
  }));
  const adjacent = (row?: Row) =>
    row && { ...row, path: "/quran/" + Number(row.h1) };
  const audio = useQuranAudio();
  const pendingSheets = new Map<number, Promise<void>>();
  function appendSheet(n: number) {
    const pending = pendingSheets.get(n);
    if (pending) return pending;
    const request = load("/pages/quran/page/" + n).then(sheet => {
      setPages(previous => previous.some(row => Number(row.page) === n)
        ? previous : [...previous, sheet].sort((a, b) => a.page - b.page));
    }).finally(() => pendingSheets.delete(n));
    pendingSheets.set(n, request);
    return request;
  }
  followMushafAudio(() => book() || practice ? "" : audio.currentRef(), pages, (n, key) => {
    if (!pages().some(sheet => Number(sheet.page) === n)) {
      void appendSheet(n).catch(() => setError("Couldn’t load the next page."));
      return;
    }
    const [surah, ayah] = key.split(":").map(Number);
    setActive({ surah, ayah });
    const scroll = () => {
      const line = root.querySelector(
        `article[data-mushaf-page="${n}"] [data-ayah="${key}"]`,
      )?.closest(".quran-mushaf-ayah-line");
      if (!line) return false;
      revealRecitedAyah(line);
      setCurrentPage(n);
      syncAddress(n);
      return true;
    };
    const frame = requestAnimationFrame(() => {
      if (scroll()) return;
      observer.observe(root, { childList: true, subtree: true });
    });
    const observer = new MutationObserver(() => { if (scroll()) observer.disconnect(); });
    onCleanup(() => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    });
  });
  async function more() {
    const next = pages().at(-1)!.page + 1;
    if (busy() || recall || next > 604) return;
    setBusy(true);
    setError("");
    try {
      await appendSheet(next);
    } catch {
      setError("Couldn’t load the next page.");
    } finally {
      setBusy(false);
    }
  }
  createEffect(() => {
    if (!new URLSearchParams(loc.search).has("script")) return;
    const url = new URL(window.location.href);
    if (url.pathname.startsWith("/quran/page/")) canonicalizeMushafScript(url);
  });
  createEffect(() => {
    if (signedInUser()?.uid) rememberPage(untrack(currentPage));
  });
  onMount(() => {
    rememberPage(currentPage());
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) void more();
    });
    if (!recall) observer.observe(sentinel);
    function track() {
      if (book() || recall || audio.playing()) return;
      const anchor = innerHeight * 0.4;
      const sheets = Array.from(
        root.querySelectorAll<HTMLElement>("article[data-mushaf-page]"),
      );
      const sheet =
        sheets.find((el) => el.getBoundingClientRect().bottom > anchor) ??
        sheets.at(-1);
      if (!sheet) return;
      const lines = Array.from(
        sheet.querySelectorAll<HTMLElement>("[data-mushaf-line-ref]"),
      );
      const line =
        lines.find((el) => el.getBoundingClientRect().bottom > anchor) ??
        lines.at(-1);
      if (!line) return;
      const page = Number(sheet.dataset.mushafPage);
      syncAddress(page);
      setCurrentPage(page);
      if (
        line.querySelector(
          '[data-ayah="' + active().surah + ":" + active().ayah + '"]',
        )
      )
        return;
      const [surah, ayah] = line.dataset.mushafLineRef!.split(":").map(Number);
      if (active().surah !== surah || active().ayah !== ayah)
        setActive({ surah, ayah });
    }
    window.addEventListener("scroll", track, { passive: true });
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener("scroll", track);
    });
  });
  return (
    <BookPage layout="mushaf"
      classList={{ "mudhakkir-review-layout": !!recall }}
    >
      <section
        ref={root}
        class="quran-mushaf-stream"
        data-reader-quran-ref={active().surah + ":" + active().ayah}
      >
        <PageMetadata browserTitle={recall ? ["Mudhakkir " + reviewRef, "Mushaf " + metadataPage()] :
          [(practice ? "Practice " : "Mushaf ") + metadataPage(), reading()[1] !== "hafs" && readingName(), ayahTitleRange(pageRange())]}
          entity={quranWork} title={recall ? title : "Quran " + (practice ? "practice" : "mushaf") + " page " + metadataPage() + readingTitle() + " | Ayat " + pageRange()}
          description={recall ? "Strengthen your recall of Quran " + reviewRef + " in the Digital Khatt Mushaf with adaptive spaced repetition."
            : (practice ? "Practice memorizing" : "Read") + " Quran page " + metadataPage() + ", ayat " + pageRange() + (practice ? ", in the 15-line Digital Khatt Mushaf with focused hide-and-reveal controls." : ", in the 15-line Digital Khatt Arabic Mushaf.")}
          path={recall ? "/quran/review" : "/quran/page/" + metadataPage() + (practice ? "?memorize" : "")} robots={recall ? "noindex,follow" : undefined} />
        <Show when={practice}>

          <header class="mudhakkir-reader-heading">
            <h1 class="visually-hidden">{title}</h1>
            <Show when={!recall}>
              <ReviewLauncher mode="onboarding" label="Get Started" />
            </Show>
          </header>
        </Show>
        <Show when={previous()}>
          {(prev) => (
            <div class="quran-practice-continuity">
              <MushafPage
                page={prev().page}
                lines={prev()
                  .lines.filter((l: Row) => l.line_type === "ayah")
                  .slice(-3)}
                words={prev().words}
                practice
                continuity
              />
            </div>
          )}
        </Show>
        <h1 hidden={practice} class="visually-hidden">
          Mushaf · Page {p.initial.page}
        </h1>
        <For each={pages()}>
          {(page) => (
            <Suspense>
              <ComparisonPage page={page.page} practice={!!practice}>
                <MushafPage
                  bookmark={bookmark}
                  page={page.page}
                  lines={page.lines}
                  words={page.words}
                  practice={practice}
                  recall={recall}
                  showReviewFooter={!!recall && page.page === pages().at(-1)?.page}
                  openBook={practice ? undefined : setBook}
                  onSelect={(w) => {
                    if (recall) return;
                    syncAddress(page.page);
                    setActive(w);
                    setCurrentPage(page.page);
                  }}
                />
              </ComparisonPage>
            </Suspense>
          )}
        </For>
        <div ref={sentinel} role="status">
          {busy() && "Loading…"}
          {error()}{" "}
          <Show when={error()}>
            <button onClick={more}>Retry</button>
          </Show>
        </div>
      </section>
      <Suspense>
        <Show when={!recall && outline() && heading()}>
          {(h) => (
            <SourceHeadingRail
              book={{ alias: "quran", shortName_en: "Quran" }}
              chapter={outline()!.chapter}
              heading={h()}
              activeId={h().id}
              items={outline()!.headings.filter(
                (r: Row) => r.level === 2 || Number(r.h2) === Number(h().h2),
              )}
              previous={adjacent(outline()!.previousChapter)}
              next={adjacent(outline()!.nextChapter)}
              href={(r) => "/quran/" + headingPath(r)}
            />
          )}
        </Show>
      </Suspense>
      <Show when={book()} keyed>
        {(page) => (
          <MushafBook
            bookmark={bookmark}
            entry={page}
            entryRef={
              page === currentPage()
                ? active().surah + ":" + active().ayah
                : undefined
            }
            onPage={syncAddress} onSheet={setSpreadSheet}
            close={(target, reference) => {
              setBook(0);
              const sheet = pages().find((row) => Number(row.page) === target);
              if (sheet) {
                const word =
                  sheet.words.find(
                    (w: Row) => w.surah + ":" + w.ayah === reference,
                  ) || sheet.words[0];
                if (target !== currentPage() || reference)
                  root
                    .querySelector<HTMLElement>(
                      `article[data-mushaf-page="${target}"] [data-ayah="${word.surah}:${word.ayah}"]`,
                    )
                    ?.scrollIntoView({ block: "nearest" });
                setActive(word);
                setCurrentPage(target);
                syncAddress(target);
              } else {
                const params = new URLSearchParams(suffix());
                if (reference) params.set("ayah", reference);
                go(
                  "/quran/page/" + target + (params.size ? "?" + params : ""),
                  { replace: true },
                );
              }
            }}
          />
        )}
      </Show>
    </BookPage>
  );
}

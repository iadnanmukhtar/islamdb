import { digits, verseScriptBody, verseScriptEnding } from "../../../../shared/verse-script";
import { isLocalReverseTafsir } from "../../../../shared/tafsir-order";
import { useQuranReadingKeys } from "./quran-reading-keys";
import { onSessionReady } from "../account/google-sign-in";
import { ActionMenu } from "../admin/action-menu";
import { RecordAction } from "../admin/record-action";
import { segmentLoader } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { bookEntity, quranPassage } from "../../shared/structured-data";
import { PageMetadata, latestRevision, PageUpdated } from "../../shared/page-metadata";
import { ReaderDiscussion } from "../discussion/reader-discussion";
import { BookPage } from "../reader/book-page";
import { searchBookContext } from "../search/search-book-context";
import { devicePreferences } from "../settings/preferences";
import { portableAyah } from "./quran-selection-copy";
import { TafsirBasmalah, QuranSurahHeading } from "./quran-surah-heading";
import {
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  sharedConfig,
  Show,
  Suspense,
} from "solid-js";
import { isServer } from "solid-js/web";

import sanitize from "sanitize-html";
import { auth, type Row } from "../../shared/data";
import { script } from "../settings/reader-settings";
import { TafsirBookSwitcher } from "./tafsir-book-switcher";
import { ChapterHeading } from "../reader/book-headings";
import { BookHeadingMenu } from "../reader/book-heading-menu";
import { SourceHeadingRail } from "../reader/source-heading-rail";
import { publishBookPagination } from "../reader/book-pagination";
import { PassageText } from "../reader/passage-text";
import { BookPrint } from "../hadith/book-print";
import { ExplanationActions } from "../hadith/explanation-actions";
import { SharhLanguageColumns } from "../sharh/sharh-language-columns";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";
import { createTafsirTools } from "./tafsir-passage-tools";
import "./tafsir-passage.css";

const workPath = (d: Row) => "/quran/tafsir/" + encodeURIComponent(d.book.slug);
const headingPath = (d: Row, heading: Row) => heading.href || workPath(d) + "/quran:" + heading.start;
const range = (d: Row) =>
  d.surah + ":" + d.start + (d.end > d.start ? "-" + d.end : "");
function focused(d: Row, url: string) {
  const value = new URL(url, "http://localhost").searchParams.get("ayah");
  const match = value?.match(/^(\d+):(\d+)$/);
  return match &&
    +match[1] === d.surah &&
    +match[2] >= d.start &&
    +match[2] <= d.end
    ? +match[2]
    : d.start;
}
function section(d: Row, n: number, level = 2) {
  return d.sections.find(
    (h: Row) =>
      h.level === level &&
      h.start &&
      h.end &&
      Number(h.start.split(":")[1]) <= n &&
      Number(h.end.split(":")[1]) >= n,
  );
}
function closestSection(d: Row, verse: number) {
  return section(d, verse, 3) || section(d, verse);
}

function SourceAyah(p: { verse: Row; current: boolean }) {
  const edition = () => p.verse[script()] ? script() : "body";
  const text = () => verseScriptBody(p.verse[edition()] || "", edition());
  return (
    <a href={"/quran:" + p.verse.num} title={"Read Quran " + p.verse.num}
      data-script={edition()} aria-current={p.current ? "location" : undefined}>
      <bdi dir="ltr">{p.verse.num}</bdi>{" "}<span data-quran-copy={portableAyah(p.verse)}>{text()}</span>{" "}
      <span class="tafsir-ayah-ending" dir="rtl">{verseScriptEnding(Number(p.verse.numInChapter), edition())}</span>
    </a>
  );
}

export function CommentaryBody(p: { entry: Row; lang: string }) {
  const markup = createMemo(() =>
    sanitize(p.entry["html_" + p.lang] || "", {
      allowedTags: [...sanitize.defaults.allowedTags, "img", "sup", "sub", "mark"],
      allowedAttributes: {
        "*": ["id", "lang", "dir", "class"],
        a: ["href", "title", "aria-label", "target", "rel"],
        img: ["src", "alt", "width", "height", "loading"],
        aside: ["aria-label"],
        span: ["aria-hidden"],
        li: ["value"],
        ol: ["start"],
      },
    }),
  );
  return (
    <InlineText explicitSave block kind="commentary" id={p.entry.id} field={p.lang==="ar"?"text":"text_" + p.lang}><section
      class="prose"
      classList={{ arabic: p.lang === "ar" }}
      lang={p.lang}
      dir={p.lang === "en" ? "ltr" : "rtl"}
      onClick={(e) => {
        if ((e.target as Element).closest('a[href^="#"]')) e.stopPropagation();
      }}
      innerHTML={markup()}
    /></InlineText>
  );
}

function Passage(p: { data: Row; url: string; previous?: { data: Row; url: string } }) {
  const d = p.data,
    book = d.book,
    verse = focused(d, p.url);
  const activeSection = section(d, verse);
  const sameChapter = () => p.previous?.data.surah === d.surah;
  const heading = closestSection(d, verse);
  const showHeading = () => {
    const previous = p.previous;
    return heading && (!previous || !sameChapter() ||
      closestSection(previous.data, focused(previous.data, previous.url))?.id !== heading.id);
  };
  const title =
    "Tafsir " +
    (book.shortName_en || book.name_en) +
    " " +
    range(d) +
    " " +
    d.chapter.title_en;
  const Tools = createTafsirTools(d, title);
  const first = d.verses[0];
  // Hydrate the server's translation. On a client-side jump, start the
  // resource after mount so the route transition cannot discard its result.
  const defaultTranslation = "en-khattab";
  const [translation, setTranslation] = createSignal(isServer || sharedConfig.context ? defaultTranslation : "");
  onMount(() => setTranslation(devicePreferences().translations?.preferredAlias || defaultTranslation));
  const [count, setCount] = createSignal(Number(first?.commented || 0)),
    [signed, setSigned] = createSignal(false);
  const [prompt, setPrompt] = createSignal(false);
  const printId = "tafsir-print-" + d.surah + "-" + d.start;
  onSessionReady(() => setSigned(!!auth()));
  return (
    <section class="tafsir-passage" data-passage-url={d.canonicalHref}>
      <Show when={!sameChapter()}><QuranSurahHeading chapter={d.chapter} surah={d.surah} /></Show>
      <nav
        class="passage-context chapter-breadcrumbs"
        aria-label="Reading location"
      >
        <For each={["en", "ar"]}>
          {(lang) => {
            const ar = lang === "ar";
            return (
              <div lang={lang} dir={ar ? "rtl" : "ltr"}>
                <a href={workPath(d)} title={ar ? book.name : book.name_en}>
                  {ar ? book.shortName : book.shortName_en}
                </a>{" "}
                ›{" "}
                <a href={workPath(d) + "/" + d.surah} title={ar ? d.chapter.title : d.chapter.title_en}>
                  {ar
                    ? digits(d.surah) + " " + d.chapter.title
                    : d.surah + " " + d.chapter.title_en}
                </a>
                <Show when={activeSection}>
                  {" "}
                  ›{" "}
                  <a href={d.canonicalHref} title={ar ? activeSection.title || activeSection.title_en : activeSection.title_en || activeSection.title}>
                    {ar
                      ? "مقطع " + digits(Number(activeSection.h2))
                      : "Passage " + Number(activeSection.h2)}
                  </a>
                </Show>
              </div>
            );
          }}
        </For>
      </nav>
      <Show when={showHeading()}>
        <ChapterHeading book={{ alias: "quran" }} heading={heading}
          headingHref={headingPath(d, heading)}
          bookmarkLocation={{key:"tafsir-heading:" + book.slug + ":" + [heading.h1, heading.h2, heading.h3].slice(0, heading.level).map(Number).join("."),
            title:(book.shortName_en || book.name_en) + " · " + (heading.title_en || heading.start)}}
          contextOnly />
      </Show>
      <ActionMenu label="Tafsir actions" edge>
      <Show when={book.source === "local" && !d.items?.length}><For each={["en","ar"]}>{lang =>
        <ContentEditor kind="book" id={book.id} action={"newCommentary." + lang} preset={{surah:String(d.surah), start:String(d.start), end:String(d.end)}} icon={lang === "en" ? "card-text" : "translate"} actionLabel={"Add " + (lang === "en" ? "English" : "Arabic") + " passage"}/>
      }</For></Show>
      <Show when={!d.intro?.id}><ContentEditor kind="book" id={book.id} action="toc.commentarySurahEnsure" preset={{surah:String(d.surah)}} icon="plus" actionLabel="Add surah introduction"/></Show>
      <ContentEditor kind="heading" id={d.intro?.id} label="tafsir introduction"/>
      </ActionMenu>
      <Show when={d.intro?.intro || d.intro?.intro_en}>
        <section
          class="chapter-introduction-panel"
          id={"note-intro-" + d.intro.id}
        >
          <div class="passage-columns chapter-introduction">
            <For each={["en", "ar"]}>
              {(lang) => (
                <Show when={lang === "en" ? d.intro.intro_en : d.intro.intro}>
                  {(body) => (
                    <section lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
                      <PassageText
                        lang={lang}
                        prefix={"intro-" + d.intro.id + lang}
                        body={body()}
                      />
                    </section>
                  )}
                </Show>
              )}
            </For>
          </div>
          <Suspense>
            <ExplanationActions hideDiscussion
              entryId={d.intro.id}
              sourceKey={"intro:" + d.intro.id}
              text={d.intro.intro_en || d.intro.intro}
            />
          </Suspense>
        </section>
      </Show>
      {/* A pending opening translation must not unmount the reading stream. */}
      <Suspense>
        <TafsirBasmalah reference={first?.num} alias={translation()} />
      </Suspense>
      <div class="tafsir-source-ayahs" lang="ar" dir="rtl">
        <For each={d.verses}>
          {(v) => <SourceAyah verse={v} current={d.end > d.start && Number(v.numInChapter) === verse} />}
        </For>
      </div>
      <For
        each={d.items}
        fallback={
          <p role="status">No tafsir text is available for this passage.</p>
        }
      >
        {(entry) => {
          const id =
            "tafsir-entry-" + (entry.id || d.surah + "-" + entry.ayahFrom);
          const body = [entry.text_en, entry.text]
            .filter(Boolean)
            .join("\n\n");
          return (
            <article class="reader-commentary tafsir-commentary" id={id}>
              <ActionMenu label="Commentary actions" edge>
              <ContentEditor kind="commentary" id={entry.id} label="tafsir"/><RecordAction kind="commentary" id={entry.id} op="commentary.revise" label="Revise tafsir passage" icon="arrow-repeat"/>
              </ActionMenu>
              <SharhLanguageColumns
                id={id + "-columns"}
                english={entry.html_en}
                arabic={entry.html_ar}
                render={(lang) => <CommentaryBody entry={entry} lang={lang} />}
              />
              <Show when={!entry.html_en && !entry.html_ar}>
                <p>No tafsir text is available for this passage.</p>
              </Show>
              <Show when={entry.ayahFrom > 0}>
                <Suspense>
                  <ExplanationActions hideDiscussion
                    entryId={entry.id || first?.id}
                    sourceKey={[
                      "tafsir",
                      book.alias,
                      d.surah,
                      entry.ayahFrom,
                    ].join(":")}
                    text={body}
                    introductionActions={() => <Tools />}
                    print={() => document.getElementById(printId)?.click()}
                  />
                </Suspense>
              </Show>
            </article>
          );
        }}
      </For>
      <Show when={first}>
        <ReaderDiscussion
          id={first.id}
          elementId={"tafsir-reflections-" + d.surah + "-" + d.start}
          label="Reflect on this tafsir passage"
          count={count()}
          signed={signed()}
          onCount={setCount}
          citation={"[" + title + "](" + d.canonicalHref + ")"}
          requireSignIn={() => setPrompt(true)}
        />
        <Show when={prompt()}>
          <ReaderSignInPrompt close={() => setPrompt(false)} reason="to reflect on this passage."/>
        </Show>
      </Show>
      <Show when={d.items.length}>
        <BookPrint book={book} page={d} tafsir triggerId={printId} />
      </Show>
    </section>
  );
}

export function TafsirPassage(p: { data: Row; url: string }) {
  useQuranReadingKeys();
  const initial = { data: p.data, url: p.url };
  const [pages, setPages] = createSignal([initial]),
    [active, setActive] = createSignal(initial);
  const [busy, setBusy] = createSignal(false),
    [failed, setFailed] = createSignal<"prev" | "next">();
  const [bar, setBar] = createSignal<HTMLElement>();
  let main!: HTMLElement,
    disposed = false;
  const d = () => active().data;
  const revision = () => latestRevision(d().items.map((r: Row) => r.lastmod));
  const verse = () => focused(d(), active().url);
  const current = () =>
    closestSection(d(), verse()) || d().chapter;
  const headingHref = (h: Row) => headingPath(d(), h);
  const title = () => {
    const passage = section(d(), verse());
    const number = passage ? " §" + d().surah + "." + Number(passage.h2) : "";
    return "Tafsir " + (d().book.shortName_en || d().book.name_en) + number + " | Ayat " + range(d());
  };
  const neighbor = (direction: "next" | "prev") =>
    (direction === "prev" ? pages()[0] : pages().at(-1)!).data.navigation[
      direction
    ];
  const loadSegment = segmentLoader();
  let lastY = 0;
  let prependResize: ResizeObserver | undefined;
  function releasePrepend() {
    prependResize?.disconnect();
    prependResize = undefined;
  }
  async function extend(direction: "next" | "prev") {
    const url = neighbor(direction);
    if (
      !url ||
      busy() ||
      !url.includes("/quran:") ||
      pages().some((p) => p.data.canonicalHref === url)
    )
      return;
    setFailed(undefined);
    setBusy(true);
    try {
      const data = await loadSegment("/pages" + url);
      if (
        disposed ||
        !data.tafsirReader ||
        pages().some((p) => p.data.canonicalHref === data.canonicalHref)
      )
        return;
      // A prepend can remove both contextual headings above the current ayah.
      // The source ayah survives, even when a basmalah precedes it.
      const anchor = direction === "prev" ? main.querySelector<HTMLElement>(".tafsir-passage > .tafsir-source-ayahs") : null;
      const top = anchor?.getBoundingClientRect().top;
      const page = { data, url: data.canonicalHref };
      setPages(direction === "prev" ? [page, ...pages()] : [...pages(), page]);
      if (anchor && top != null) {
        releasePrepend();
        const restore = () => {
          const delta = anchor.getBoundingClientRect().top - top;
          if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
          // Our own correction must not activate another passage or fetch forward.
          lastY = scrollY;
        };
        restore();
        const inserted = main.querySelector(".tafsir-passage");
        if (inserted) {
          prependResize = new ResizeObserver(restore);
          prependResize.observe(inserted);
        }
      }
    } catch {
      if (!disposed) setFailed(direction);
    } finally {
      if (!disposed) setBusy(false);
    }
  }
  publishBookPagination(() => ({
    chapterReader: true,
    tafsirLocation: { url: active().url, reference: d().surah + ":" + verse() },
    previous: d().navigation.prev,
    next: d().navigation.next,
    previousTitle: d().introductionHref && d().navigation.prev === d().introductionHref ? "Introduction" : "Previous tafsir passage",
    nextTitle: "Next tafsir passage",
  }));
  onMount(() => {
    const masthead = document.querySelector(".unlocked-header");
    if (masthead) {
      const placeHeadings = () => bar()?.style.setProperty("--tafsir-masthead-height", masthead.getBoundingClientRect().height + "px");
      const observer = new ResizeObserver(placeHeadings);
      observer.observe(masthead);
      placeHeadings();
      onCleanup(() => observer.disconnect());
    }
    lastY = scrollY;
    let frame = 0;
    function update() {
      frame = 0;
      if (scrollY === lastY) return;
      releasePrepend();
      const nodes = Array.from(
        main.querySelectorAll<HTMLElement>("[data-passage-url]"),
      );
      const focus = Math.max(innerHeight * 0.35, main.querySelector(".commentary-book-switcher")?.getBoundingClientRect().bottom ?? 0);
      let index = 0;
      while (index + 1 < nodes.length && nodes[index + 1].getBoundingClientRect().top <= focus)
        index++;
      const atEnd = !neighbor("next") && scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
      // Removing repeated headings can leave the anchored passage just below
      // the focus line. A small forward scroll must never select its predecessor.
      const currentIndex = pages().indexOf(active());
      const forward = scrollY > lastY;
      const target = forward ? Math.max(index, currentIndex) : Math.min(index, currentIndex);
      const page = atEnd ? pages().at(-1) : pages()[target];
      if (page && active() !== page) {
        setActive(page);
        history.replaceState(history.state, "", page.url);
      }
      if (!failed()) {
        if (!forward && nodes[0]?.getBoundingClientRect().top > -350)
          void extend("prev");
        if (
          forward &&
          nodes.at(-1)!.getBoundingClientRect().bottom < innerHeight + 400
        )
          void extend("next");
      }
      lastY = scrollY;
    }
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // At either edge a wheel or touch gesture may produce no scroll event.
    const edge = (delta: number, gesture: WheelEvent | TouchEvent) => {
      if (failed() || gesture.ctrlKey || (delta < 0 && scrollY >= 10)) return;
      if (document.querySelector("dialog[open], .offcanvas.show, .book-switch-picker[open], .reader-section-nav details[open]")) return;
      if (delta < 0 && neighbor("prev")?.includes("/quran:")) {
        // At the top, native momentum can otherwise carry this gesture into
        // the newly inserted passage as soon as it arrives.
        if (scrollY <= 0 && gesture.cancelable) gesture.preventDefault();
        void extend("prev");
      } else if (delta > 0 && main.getBoundingClientRect().bottom < innerHeight + 100) void extend("next");
    };
    const wheel = (e: WheelEvent) => edge(e.deltaY, e);
    let touchY = 0;
    const touchStart = (e: TouchEvent) => { touchY = e.touches[0].clientY; };
    const touchMove = (e: TouchEvent) => {
      const y = e.touches[0].clientY;
      if (e.touches.length === 1 && Math.abs(touchY - y) > 8) {
        edge(touchY - y, e);
        touchY = y;
      }
    };
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("wheel", wheel, { passive: false });
    main.addEventListener("touchstart", touchStart, { passive: true });
    main.addEventListener("touchmove", touchMove, { passive: false });
    onCleanup(() => {
      disposed = true;
      releasePrepend();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("wheel", wheel);
      main.removeEventListener("touchstart", touchStart);
      main.removeEventListener("touchmove", touchMove);
    });
  });
  return (
    <>
      <BookHeadingMenu
        navRef={setBar}
        current={current().title_en || current().title}
        activeId={Number(current().id)}
        items={d().sections}
        href={headingHref}
        canOpen={(h) => !!h.start}
      />
      <BookPage layout="reader" {...searchBookContext(d().book, "tafsir")}
        ref={main}
        class="tafsir-passage-layout ux-system"
        data-reader-quran-ref={d().surah + ":" + verse()}
        data-tafsir-navigation={isLocalReverseTafsir(d().book) ? d().book.slug : undefined}
      >
        <PageMetadata entity={{ "@type": "CreativeWork", "@id": d().canonicalHref + "#commentary", name: title(),
          isPartOf: bookEntity(d().book, workPath(d())), about: quranPassage(d().chapter, range(d())) }}
          title={title()} description={"Tafsir " + (d().book.shortName_en || d().book.name_en).replace(/^Tafsir\s+/i, "") + " — " + d().chapter.title_en + " " + range(d()) + ": " + (d().items[0]?.text_en || d().items[0]?.html_en || d().items[0]?.text || d().items[0]?.html_ar || "")}
          path={d().canonicalHref} article modified={revision()} previous={d().navigation.prev} next={d().navigation.next} />
        <section class="col-lg">
          <h1 class="visually-hidden">{title()}</h1>
          <TafsirBookSwitcher
            book={d().book}
            headingsBar={bar()}
            passage={d().canonicalHref}
            search={new URL(active().url, "http://localhost").search}
          />
          <For each={pages()}>
            {(page, index) => (
              <Passage {...page} previous={pages()[index() - 1]} />
            )}
          </For>
          <Show when={busy()}>
            <p role="status">Loading tafsir passage…</p>
          </Show>
          <Show when={failed()}>
            {(direction) => (
              <p role="alert">
                The passage could not load.{" "}
                <button onClick={() => extend(direction())}>Retry</button>
              </p>
            )}
          </Show>
          <nav class="tafsir-adjacent" aria-label="Adjacent tafsir passages">
            <Show when={d().navigation.prev}>
              {(href) => (
                <a href={href()} rel="prev">
                  ← Previous
                </a>
              )}
            </Show>
            <Show when={d().navigation.next}>
              {(href) => (
                <a href={href()} rel="next">
                  Next →
                </a>
              )}
            </Show>
          </nav>
          <PageUpdated date={revision()} />
        </section>
        <SourceHeadingRail
          book={d().book}
          bookHref={workPath(d())}
          chapter={d().chapter}
          heading={current()}
          previous={d().previousChapter}
          next={d().nextChapter}
          items={d().sections}
          activeId={Number(current().id)}
          href={headingHref}
          bookLinks={
            <Show when={!d().previousChapter}>
              <For each={d().introductions}>
                {(article) => (
                  <a
                    href={
                      d().introductionHref +
                      (d().introductions.length > 1
                        ? "#article-" + article.h2
                        : "")
                    }
                  >
                    {article.title || "Introduction"}
                  </a>
                )}
              </For>
            </Show>
          }
        />
      </BookPage>
    </>
  );
}

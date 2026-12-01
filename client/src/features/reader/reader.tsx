import { TafsirPassage } from "../quran/tafsir-passage";
import { BookHeadingRail } from "./book-heading-rail";
import { SharhLanguageColumns } from "../sharh/sharh-language-columns";
import { BookPrint } from "../hadith/book-print";
import { ContentShare } from "../hadith/content-share";
import { Icon } from "../../shell/unlocked-shell";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { SharhPassage } from "../sharh/sharh-passage";
import { ItemTranslation } from "./item-translation";
import { AyahStudy, AyahDialog, ayahAudioUrl } from "../quran/ayah-study";
import { devicePreferences } from "../settings/preferences";
import { QuranShare } from "../quran/quran-share";
import { MushafReader } from "../quran/mushaf-reader";
import { BookIntroduction } from "../hadith/hadith-contents";
import { HadithToc, HadithDetail, HadithChapter } from "../hadith/hadith-pages";
import { PassageText } from "./passage-text";
import {
  createResource,
  createSignal,
  createMemo,
  Match,
  Switch,
  createEffect,
  onMount,
  onCleanup,
  For,
  Show,
} from "solid-js";
import { HttpStatusCode } from "@solidjs/start";
import { Navigate, useLocation, useNavigate } from "@solidjs/router";
import { Title, Meta } from "@solidjs/meta";
import { load, json, type Row } from "../../shared/data";
import { Markdown, html } from "../../shared/text";
const links = [
  ["Quran", "/quran"],
  ["Tafsir", "/quran/tafsir"],
  ["Translations", "/quran/translations"],
  ["Hadith", "/books?type=hadith"],
  ["Sharh", "/sharh"],
  ["Sirah", "/books?type=sirah"],
];
function bookUrl(r: Row) {
  const alias = encodeURIComponent(
    r.type === "tafsir"
      ? r.alias.replace(/^((en|ar)-)?(tafsir-)?/, "")
      : r.alias,
  );
  return (
    ({ tafsir: "/quran/tafsir/", trans: "/quran/", sharh: "/sharh/" }[
      r.type as string
    ] || "/") + alias
  );
}
function name(r?: Row) {
  return (
    r?.name_en ||
    r?.shortName_en ||
    r?.title_en ||
    r?.title ||
    r?.name ||
    r?.alias
  );
}
import { script as edition } from "../settings/reader-settings";
export function Reader() {
  const loc = useLocation(),
    go = useNavigate(),
    path = () => loc.pathname,
    query = () => new URLSearchParams(loc.search),
    search = () => query().get("q") || "";
  const catalog = () =>
    ["/", "/books", "/sharh", "/quran/tafsir", "/quran/translations"].includes(
      path(),
    ) && !search();
  const studyRoute = () =>
    path().match(
      /^\/(?:quran\/(?!translations\/|tafsir\/)([^/]+)\/)?((?:quran|passage):\d+:\d+(?:-\d+)?)$/,
    );
  const studySection = () =>
    path().match(
      /^\/quran\/(?:(?!tafsir\/|translations\/|\d+\/)([^/]+)\/)?(\d+\/\d+(?:\/\d+)?)$/,
    );
  const work = () => studyRoute()?.[1] || studySection()?.[1];
  const study = () => !!(studyRoute() || studySection());
  const basePath = () =>
    studyRoute()
      ? "/" + studyRoute()![2]
      : studySection()
        ? "/quran/" + studySection()![2]
        : path();
  const api = () =>
    search()
      ? (path() === "/quran" ? "/pages/quran" : "/search") + loc.search
      : "/pages" + (path() === "/" ? "/books" : path()) + loc.search;
  const [result] = createResource(api, async (key) => {
    try {
      const source =
        work() && !search() ? "/pages" + basePath() + loc.search : key;
      const data =
        source === key
          ? await load(key)
          : (await Promise.all([load(key), load(source)]))[1];
      return { data, pageUrl: key.slice("/pages".length), status: 200, error: "" };
    } catch (e: any) {
      return { data: {} as Row, status: e.status || 503, error: e.message };
    }
  });
  const data = () => result()?.data || {},
    book = () => data().book,
    selected = () => data().item,
    rows = () => data().passage?.items || data().items || [];
  const title = createMemo(() =>
    search()
      ? "Search results for " + search()
      : studyRoute()
        ? "Quran " + studyRoute()![2].split(":").slice(1).join(":")
        : /^\/quran\/translations\/quran:/.test(path())
          ? "Quran " + path().split("quran:")[1] + " · Translations"
          : path() === "/sharh"
            ? "Sharh"
            : path() === "/quran/tafsir"
              ? "Tafsir"
              : path() === "/quran/translations"
                ? "Translations"
                : catalog()
                  ? query().get("type") === "hadith"
                    ? "Hadith collections"
                    : query().get("type") === "sirah"
                      ? "Sirah"
                      : "Library"
                  : (selected()
                      ? (book()?.shortName_en || book()?.alias) +
                        " " +
                        (selected().displayNumber || selected().num)
                      : "") ||
                    name(data().heading) ||
                    name(book()) ||
                    (data().page
                      ? "Mushaf · Page " + data().page
                      : decodeURIComponent(path().slice(1)).replace(
                          /^quran:/,
                          "Quran ",
                        )),
  );
  const parallelRef = () => {
    if (study() || data().tafsirReader || (book()?.type === "sharh" && data().kind)) return "";
    const r = rows()[0];
    if (!r) return "";
    if (r.parentNumber) return "/" + r.parentBook + ":" + r.parentNumber;
    if (r.surah && r.ayahFrom != null)
      return (
        "/quran:" +
        r.surah +
        ":" +
        r.ayahFrom +
        (r.ayahTo > r.ayahFrom ? "-" + r.ayahTo : "")
      );
    return "";
  };
  const verseRef = () =>
    studyRoute()?.[2].match(/^(?:quran|passage):(\d+):(\d+)(?:-(\d+))?$/);
  const chapter = () =>
    Number(
      verseRef()?.[1] ||
        studySection()?.[2].split("/")[0] ||
        data().words?.[0]?.surah,
    ) || 0;
  const [chapterInfo] = createResource(chapter, async (n) =>
    n ? load("/pages/quran/" + n + "?limit=100").catch(() => null) : null,
  );
  const [preferred, setPreferred] = createSignal("en-khattab");
  onMount(() =>
    setPreferred(
      devicePreferences().translations?.preferredAlias || "en-khattab",
    ),
  );
  const translation = () => work() || preferred();
  const activeSection = () =>
    chapterInfo()?.headings?.items?.find((h: Row) => {
      const ayah = Number(
        verseRef()?.[2] || String(data().heading?.start || "").split(":")[1],
      );
      return (
        Number(String(h.start).split(":")[1]) <= ayah &&
        Number(String(h.end).split(":")[1]) >= ayah
      );
    });
  const studyChildren = () => data().heading?.level === 3
    ? [data().heading]
    : data().headings?.items || [];
  const studyHeadingUrl = (r: Row) =>
    "/quran/" + (work() ? encodeURIComponent(work()!) + "/" : "") +
    [r.h1, r.h2, r.h3].slice(0, r.level).map(Number).join("/");
  const translationName = () =>
    translations()?.items?.find((w: Row) => w.alias === translation())
      ?.shortName_en || translation();
  const [translations] = createResource(study, () =>
    load("/pages/quran/translations?limit=100").catch(() => null),
  );
  const [translated] = createResource(
    () => {
      const visible = rows();
      if (!study() || !visible.length || !visible[0].num) return false;
      const first = visible[0].num,
        last = visible.at(-1).num;
      return (
        "/pages/quran/" +
        encodeURIComponent(translation()) +
        "/quran:" +
        first +
        (first === last ? "" : "-" + last.split(":")[1]) +
        "?limit=100"
      );
    },
    (key) => load(key).catch(() => null),
  );
  function translationFor(r: Row) {
    if (!study()) return undefined;
    const n = Number(String(r.num).split(":")[1]);
    return (
      study() &&
      translated()?.items?.find(
        (entry: Row) =>
          Number(entry.surah) === chapter() &&
          entry.ayahFrom <= n &&
          entry.ayahTo >= n,
      )
    );
  }
  function switchWork(alias: string) {
    const ref = studyRoute()?.[2] || studySection()?.[2];
    go("/quran/" + encodeURIComponent(alias) + "/" + ref + loc.search);
  }
  const [parallel] = createResource(parallelRef, async (ref) =>
    ref ? await load("/pages" + ref) : null,
  );
  const [tajwid, setTajwid] = createSignal(false);
  const [guide] = createResource(
    () =>
      tajwid() && /^\/quran:\d+:\d+$/.test(basePath()) ? basePath() : false,
    async (p) =>
      load("/reader/quran/tajwid/" + p.slice(7).replace(":", "/")).catch(
        () => ({ segments: [] }),
      ),
  );
  const [highlight, setHighlight] = createSignal("");
  const [audio, setAudio] = createSignal(""),
    [message, setMessage] = createSignal("");
  const previous = () => data().previous || adjacent(-1),
    next = () => data().next || adjacent(1);
  function adjacent(step: number) {
    const match = basePath().match(/^(\/quran\/page\/|\/quran:\d+:)(\d+)$/);
    if (!match) return "";
    const n = +match[2] + step;
    return n >= 1 &&
      n <= (data().lastAyah || (path().includes("/page/") ? 604 : 286))
      ? (work() ? "/quran/" + encodeURIComponent(work()!) : "") +
          match[1] +
          n +
          (path().includes("/page/") ? loc.search : "")
      : "";
  }
  createEffect(() => {
    const key = api(),
      targets = [
        previous(),
        next(),
        /^\/quran:\d+:\d+$/.test(path())
          ? "/quran/tafsir/jalalayn" + path()
          : "",
        ...(data().sharh || [])
          .slice(0, 1)
          .map((r: Row) => r.href || "/sharh/" + r.alias + path()),
      ].filter(Boolean);
    if (typeof window === "undefined") return;
    setAudio("");
    setMessage("");
    const prefetch = () => {
      void load(key).catch(() => {});
      for (const target of targets)
        void load("/pages" + target).catch(() => {});
    };
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(prefetch, { timeout: 1500 });
      onCleanup(() => window.cancelIdleCallback(id));
    } else {
      const id = setTimeout(prefetch, 450);
      onCleanup(() => clearTimeout(id));
    }
  });
  onMount(() => {
    const turn = (e: KeyboardEvent) => {
      if (
        document.querySelector("dialog[open]") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return;
      if (
        document.querySelector(".chapter-stream") &&
        ["ArrowRight", "ArrowLeft"].includes(e.key)
      ) {
        e.preventDefault();
        document
          .querySelector<HTMLButtonElement>(
            e.key === "ArrowRight"
              ? '.reading-dock [aria-label="Next page"]'
              : '.reading-dock [aria-label="Previous page"]',
          )
          ?.click();
        return;
      }
      const url =
        e.key === "ArrowRight"
          ? next()
          : e.key === "ArrowLeft"
            ? previous()
            : "";
      if (url) {
        e.preventDefault();
        go(url);
      }
    };
    window.addEventListener("keydown", turn);
    onCleanup(() => window.removeEventListener("keydown", turn));
  });
  function page(offset: number) {
    const q = query();
    q.set("offset", String(offset));
    return path() + "?" + q;
  }
  function headingUrl(r: Row) {
    return (
      bookUrl(book()) +
      "/" +
      [r.h1, r.h2, r.h3].slice(0, r.level).map(Number).join("/")
    );
  }
  function recordUrl(r: Row) {
    if (study())
      return (
        (work() ? "/quran/" + encodeURIComponent(work()!) : "") +
        "/quran:" +
        r.num
      );
    return "/" + (book()?.alias || "quran") + ":" + (r.displayNumber || r.num);
  }
  async function play(ref: string) {
    try {
      setAudio(await ayahAudioUrl(ref));
    } catch (e: any) {
      setMessage(e.message);
    }
  }
  function item(r: Row) {
    const headingSharh = () => book()?.type === "sharh" && path().includes("/heading/");
    const arabicBody = () => r[edition()] || r.body || r.text || r.intro;
    const englishBody = () => study() ? translationFor(r)?.text_en : r.body_en || r.text_en || r.intro_en;
    const sourceText = (lang: "en" | "ar") => (
      <PassageText lang={lang} prefix={"source-" + r.id + "-" + lang}
        body={lang === "ar" ? arabicBody() : englishBody()}
        notes={lang === "ar" ? r.footnotes || r.footnote : study() ? translationFor(r)?.footnotes_en : r.footnotes_en || r.footnote_en} />
    );
    return (
      <article
        id={study() ? "ayah-" + r.num : headingSharh() ? "note-heading-sharh-" + r.id : path().endsWith("/introduction") && r.h2 != null ? "article-" + Number(r.h2) : "reading"}
        class="reader-passage"
        classList={{ "selected-ayah": study() && highlight() === r.num }}
        onClick={() => {
          if (study()) setHighlight(r.num);
        }}
      >
        <div class="ui-toolbar d-flex flex-wrap align-items-center">
          <Show when={r.num}>
            <a href={recordUrl(r)}>
              {book()?.shortName_en || "Quran"} {r.displayNumber || r.num}
            </a>
          </Show>
          <Show when={r.alias}>
            <a href={bookUrl({ ...r, type: book()?.type || "trans" })}>
              {r.alias}
            </a>
          </Show>
          <Show when={r.parentNumber}>
            <a href={"/" + r.parentBook + ":" + r.parentNumber}>
              Parent hadith
            </a>
            <HadithDetailLink href={"/" + r.parentBook + ":" + r.parentNumber} />
          </Show>
        </div>
        <Show when={r.title || r.title_en}>
          <h3 dir="auto">{name(r)}</h3>
        </Show>
        <Switch fallback={<>{sourceText("ar")}{sourceText("en")}</>}>
          <Match when={headingSharh()}>
            <SharhLanguageColumns id={"heading-commentary-columns-" + r.id}
              english={englishBody()} arabic={arabicBody()} render={lang => (
                <section lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>{sourceText(lang)}</section>
              )} />
          </Match>
          <Match when={!study() && (book()?.type === "hadith" || book()?.type === "sirah")}>
            <div class="passage-bilingual">
              <div>
                <Markdown text={r.chain_en} />
                <PassageText
                  lang="en"
                  prefix={"sirah-" + r.id + "-en"}
                  body={r.body_en}
                  notes={r.footnote_en}
                />
              </div>
              <div>
                <Markdown arabic text={r.chain} />
                <PassageText
                  lang="ar"
                  prefix={"sirah-" + r.id + "-ar"}
                  body={r.body}
                  notes={r.footnote}
                />
              </div>
            </div>
          </Match>
        </Switch>
        <PassageText
          lang="ur"
          prefix={"source-" + r.id + "-ur"}
          body={translationFor(r)?.text_ur || r.text_ur}
          notes={translationFor(r)?.footnotes_ur || r.footnotes_ur}
        />
        <Markdown text={r.note_en} />
        <Markdown arabic text={r.note} />
        <Show
          when={
            /^\d+:\d+$/.test(r.num || "") &&
            (study() || book()?.alias === "quran" || !book())
          }
        >
          <div class="ui-toolbar d-flex flex-wrap align-items-center">
            <QuranShare reference={r.num} item={r} alias={translation()} />
            <button onClick={() => play(r.num)}>Listen</button>
            <Show when={study()}>
              <AyahDialog refNum={r.num} />
            </Show>
            <a href={"/quran/translations/" + r.num.replace(":", "/")}>
              Compare translations
            </a>
            <a href={"/quran/tafsir/jalalayn/quran:" + r.num}>Read tafsir</a>
            <a href={"/quran/review?ref=" + r.num}>Practice</a>
          </div>
        </Show>
        <Show when={book()?.type === "tafsir" && r.id}>
          <div class="reading-action-bar"><ContentShare sourceKey={["tafsir",r.alias || book()?.alias,r.surah,r.ayahFrom].join(":")} body={[r.text_en,r.text,r.text_ur].filter(Boolean).join("\n\n")}/></div>
          <ItemTranslation id={r.id} type="tafsir" />
        </Show>
        <Show when={headingSharh() && r.id}>
          <div class="reading-action-bar"><ContentShare sourceKey={"heading-sharh:" + r.id} body={r.text_en || r.text}/></div>
        </Show>
        <Show when={study() && r.num}>
          <AyahStudy refNum={r.num} arabic={r.body_ar_alt || r.body} />
        </Show>
      </article>
    );
  }
  return (
    <>
      <Show when={result()?.pageUrl === path() + loc.search && data().canonicalHref !== path() && data().canonicalHref}>
        {(dest) => {
          const params = new URLSearchParams(loc.search);
          if (data().focus) {
            const selected = params.get("ayah")?.match(/^(\d+):(\d+)$/);
            if (!selected || +selected[1] !== data().surah || +selected[2] < data().start || +selected[2] > data().end)
              params.set("ayah", data().focus);
          }
          return <Navigate href={dest() + (params.size ? "?" + params : "")} />;
        }}
      </Show>
      <Title>{title()} · IslamDB</Title>
      <Meta property="og:title" content={title() + " · IslamDB"} />
      <Show
        when={
          (book()?.type === "hadith" || book()?.type === "sirah") &&
          !study() &&
          (selected() || data().heading || data().headings || path().endsWith("/introduction"))
        }
        fallback={
          <Show
            when={(data().tafsirReader || book()?.type === "sharh" && data().kind && rows().length) && result()?.pageUrl} keyed
            fallback={
              <Show when={data().lines && result()?.pageUrl} keyed fallback={
              <div
                class="ui-sidebar-layout corpus-layout row g-0"
                classList={{
                  "verse-reader": !!verseRef(),
                  "hadith-detail": !!selected(),
                  "mushaf-layout": !!data().lines,
                }}
              >
                <BookHeadingRail class="reader-rail col-lg-3 order-lg-2" label="Reader contents" header={<>
                  <h2>
                    {study()
                      ? translationName()
                      : book()?.shortName_en || "Book contents"}
                  </h2>
                  <Show when={book()}>
                    <a href={bookUrl(book())}>{name(book())}</a>
                  </Show>
                  </>}>
                  <For each={!studySection() && data().headings?.items?.slice(0, 24)}>
                    {(r) => <a href={headingUrl(r)}>{name(r)}</a>}
                  </For>
                  <Show when={selected()}>
                    <a href="#reading">Hadith</a>
                    <a href="#grades">Scholarly Grades</a>
                    <a href="#narrators">Chain of Narrators</a>
                    <a href="#explanations">Explanations</a>
                  </Show>
                  <Show when={chapterInfo()}>
                    <strong>
                      {chapter()} {chapterInfo()?.heading?.title_en}
                    </strong>
                    <For each={chapterInfo()?.headings?.items}>
                      {(r) => (
                        <>
                          <a aria-current={activeSection()?.id === r.id && data().heading?.level !== 3 ? "page" : undefined}
                            href={studyHeadingUrl(r)}>
                            {Number(r.h2)} {name(r)}
                          </a>
                          <Show when={studySection() && Number(data().heading?.h2) === Number(r.h2)}>
                            <For each={studyChildren()}>{child => (
                              <a class="reader-rail-subsection" href={studyHeadingUrl(child)}
                                aria-current={child.id === data().heading?.id ? "page" : undefined}>
                                {Number(child.h2)}.{Number(child.h3)} {name(child)}
                              </a>
                            )}</For>
                          </Show>
                        </>
                      )}
                    </For>
                  </Show>
                  <Show when={!book() && !chapter()}>
                    <For each={links}>
                      {([label, url]) => <a href={url}>{label}</a>}
                    </For>
                  </Show>
                </BookHeadingRail>
                <section class="reader-workspace col-lg" data-reader-quran-ref={data().heading?.start || (data().words?.length ? data().words[0].surah + ":" + data().words[0].ayah : chapter() ? chapter() + ":1" : undefined)}
                  data-reader-quran-book={work() || (book()?.type === "trans" ? book()?.alias : (study() || book()?.alias === "quran" && data().heading) ? translation() : undefined)} data-reader-quran-page={data().heading?.mushafPage}>
                  <Show when={search()}>
                    <button type="button" class="ux-secondary-action" aria-haspopup="dialog"
                      onClick={() => window.dispatchEvent(new Event("islamdb-edit-search"))}>Edit search</button>
                  </Show>
                  <Show when={study()}>
                    <label class="study-phone-nav">
                      Passages{" "}
                      <select
                        aria-label="Navigate passages"
                        onChange={(e) => go(e.currentTarget.value)}
                      >
                        <For each={chapterInfo()?.headings?.items}>
                          {(h) => (
                            <option
                              selected={activeSection()?.id === h.id}
                              value={
                                "/quran/" +
                                (work() ? work() + "/" : "") +
                                chapter() +
                                "/" +
                                Number(h.h2)
                              }
                            >
                              {Number(h.h2)} {name(h)}
                            </option>
                          )}
                        </For>
                      </select>
                    </label>
                    <label class="translation-switch">
                      Switch translation{" "}
                      <select
                        value={translation()}
                        onChange={(e) => switchWork(e.currentTarget.value)}
                      >
                        <For each={translations()?.items}>
                          {(r) => (
                            <option
                              value={r.alias}
                              selected={r.alias === translation()}
                            >
                              {r.shortName_en || r.name_en}
                            </option>
                          )}
                        </For>
                      </select>
                    </label>
                    <div class="surah-heading">
                      <button type="button" class="quran-mushaf-navigation-label quran-surah-navigation-title"
                        data-bs-toggle="offcanvas" data-bs-target="#quran-navigation-rail" data-navigation-open-tab="surah"
                        data-navigation-surah={chapter()} aria-controls="quran-navigation-rail">
                        {chapter()}. {chapterInfo()?.heading?.title_en}
                      </button>
                      <img class="surah-name-art" src={"/static/img/quran/surah-header/names/"+chapter()+".svg"} alt={chapterInfo()?.heading?.title || ""} />
                    </div>
                  </Show>
                  <Show when={study() && activeSection()}>
                    {(h) => (
                      <nav class="passage-context">
                        <a href={"/quran/" + translation()}>
                          {translationName()}
                        </a>{" "}
                        <Icon name="chevron-right" />{" "}
                        <a href={"/quran/" + chapter()}>
                          {chapterInfo()?.heading?.title_en}
                        </a>{" "}
                        <Icon name="chevron-right" />{" "}
                        <a
                          href={
                            "/quran/" +
                            translation() +
                            "/" +
                            chapter() +
                            "/" +
                            Number(h().h2)
                          }
                        >
                          Passage {Number(h().h2)}
                        </a>
                      </nav>
                    )}
                  </Show>
                  <h1 classList={{ "sr-reading-title": study() }}>{title()}</h1>
                  <Show when={result()?.error}>
                    <HttpStatusCode code={result()!.status} />
                    <p role="alert">{result()?.error}</p>
                  </Show>
                  <Show when={book() && !selected() && book()}>
                    {(b) => (
                      <p class="ui-byline" dir="auto">
                        {b().name} ·{" "}
                        {b().authorShortName_en || b().authorShortName}
                      </p>
                    )}
                  </Show>
                  <Show when={!catalog() && !search() && !result()?.error}>
                    <div class="ui-toolbar d-flex flex-wrap align-items-center">
                      <Show when={/^\/quran\/tafsir\/[^/]+\/(?:quran:)?\d+/.test(path()) && rows()[0]?.surah && book()}>
                        <BookPrint book={book()} page={data()} tafsir />
                      </Show>
                      <Show when={studyRoute()?.[2].includes("-")}><QuranShare reference={studyRoute()![2].split(":").slice(1).join(":")} alias={translation()} /></Show>
                      <a href={"/notebook?cite=" + encodeURIComponent(path())}>
                        Add to notebook
                      </a>
                      <Show when={/^\/quran:\d+:\d+$/.test(basePath())}>
                        <button
                          aria-pressed={tajwid()}
                          onClick={() => setTajwid(!tajwid())}
                        >
                          Tajwid colors
                        </button>
                      </Show>
                      <Show when={previous()}>
                        <a data-reader-prev href={previous()}>
                          <Icon name="arrow-left-short" /> Previous
                        </a>
                      </Show>
                      <Show when={next()}>
                        <a data-reader-next href={next()}>
                          Next <Icon name="arrow-right" />
                        </a>
                      </Show>
                    </div>
                  </Show>
                  <Show when={message()}>
                    <p>{message()}</p>
                  </Show>
                  <Show when={audio()}>
                    <audio controls autoplay src={audio()} />
                  </Show>
                  <Show when={parallel()}>
                    <section class="passage-parallel">
                      <a href={parallelRef()}>Primary text</a>{" "}
                      <Show when={parallel()?.book?.type === "hadith"}><HadithDetailLink href={parallelRef()} /></Show>
                      <For
                        each={
                          parallel()?.items ||
                          [parallel()?.item].filter(Boolean)
                        }
                      >
                        {(r) => (
                          <>
                            <PassageText
                              lang="ar"
                              prefix={"sirah-" + r.id + "-ar"}
                              body={r.body}
                              notes={r.footnote}
                            />
                            <PassageText
                              lang="en"
                              prefix={"sirah-" + r.id + "-en"}
                              body={r.body_en}
                              notes={r.footnote_en}
                            />
                          </>
                        )}
                      </For>
                    </section>
                  </Show>
                  <Show when={tajwid() && guide()}>
                    <section>
                      <h2>Hafs · Tajwid</h2>
                      <div dir="rtl" class="arabic tajwid">
                        <For
                          each={guide()?.segments}
                          fallback={<p>Annotated text unavailable.</p>}
                        >
                          {(part) => (
                            <span
                              data-rule={part.rule}
                              title={part.rule.replaceAll("_", " ")}
                            >
                              {part.text}
                            </span>
                          )}
                        </For>
                      </div>
                      <a
                        href={
                          "https://quran.com/" +
                          basePath().slice(7).replace(":", "/")
                        }
                      >
                        Quran.com edition
                      </a>
                    </section>
                  </Show>
                  <Show when={data().introduction}>
                    <h2>Introduction</h2>
                    <Markdown arabic text={data().introduction.intro} />
                    <Markdown text={data().introduction.intro_en} />
                    <a href={path() + "/introduction"}>Full introduction</a>
                  </Show>
                  <For
                    each={[data().chapterIntroduction, data().heading].filter(
                      Boolean,
                    )}
                  >
                    {(r) => (
                      <>
                        <Markdown arabic text={r.intro} />
                        <Markdown text={r.intro_en} />
                      </>
                    )}
                  </For>
                  <Show when={data().coveredBooks}>
                    <div class="ui-toolbar d-flex flex-wrap align-items-center">
                      <For each={data().coveredBooks}>
                        {(r) => (
                          <a
                            href={
                              path() + "?book=" + encodeURIComponent(r.alias)
                            }
                          >
                            {name(r)}
                          </a>
                        )}
                      </For>
                    </div>
                  </Show>
                  <For each={data().headings?.items}>
                    {(r) => (
                      <a class="ui-list-entry" href={headingUrl(r)}>
                        <b>{name(r)}</b>
                        <span dir="rtl">{r.title}</span>
                      </a>
                    )}
                  </For>
                  <For each={rows()}>
                    {(r) =>
                      search() ? (
                        <article>
                          <a href={r.url}>
                            <b>{r.title}</b>
                          </a>{" "}
                          <Show when={r.corpus === "hadith"}><HadithDetailLink href={r.url} /></Show>
                          <p dir="auto" innerHTML={html(r.snippet || "")} />
                        </article>
                      ) : catalog() ? (
                        <a class="ui-list-entry" href={bookUrl(r)}>
                          <div>
                            <small>{r.type}</small>
                            <b>{name(r)}</b>
                            <em>{r.authorShortName_en}</em>
                          </div>
                          <span dir="rtl">{r.name || r.shortName}</span>
                        </a>
                      ) : data().coveredBooks ? (
                        <p>
                          {r.href ? <a href={r.href}>{name(r)}</a> : name(r)}
                        </p>
                      ) : (
                        item(r)
                      )
                    }
                  </For>
                  <Show when={study() && activeSection()}>{section=>
                    <div class="ui-toolbar"><QuranShare label="Share this Quran passage" reference={section().start === section().end ? section().start : section().start + "-" + String(section().end).split(":")[1]} alias={translation()} /></div>
                  }</Show>
                  <Show when={selected()}>{(r) => item(r())}</Show>
                  <span id="grades" />
                  <For
                    each={[
                      ...(data().grades || []),
                      ...(data().legacyGrades || []),
                    ]}
                  >
                    {(r) => (
                      <p>
                        {r.grader_en || r.shortName_en || r.grader} ·{" "}
                        {r.grade_en || r.grade}
                      </p>
                    )}
                  </For>
                  <span id="narrators" />
                  <For each={data().narrators}>
                    {(r) => (
                      <span class="tag">
                        {/^https?:/.test(r.source_url) ? (
                          <a href={r.source_url}>{r.name}</a>
                        ) : (
                          r.name
                        )}
                      </span>
                    )}
                  </For>
                  <span id="explanations" />
                  <For each={data().sharh}>
                    {(r) => (
                      <p>
                        <a href={r.href || "/sharh/" + r.alias + path()}>
                          {name(r)}
                        </a>
                      </p>
                    )}
                  </For>
                  <Show when={search() && !rows().length && !result.loading}>
                    <p>No matching records.</p>
                  </Show>
                  <div class="ui-toolbar d-flex flex-wrap align-items-center">
                    <Show when={Number(query().get("offset")) > 0}>
                      <a
                        href={page(
                          Math.max(0, Number(query().get("offset")) - 25),
                        )}
                      >
                        Previous results
                      </a>
                    </Show>
                    <Show
                      when={
                        (data().nextOffset ??
                          data().headings?.nextOffset ??
                          data().passage?.nextOffset) != null
                      }
                    >
                      <a
                        href={page(
                          data().nextOffset ??
                            data().headings?.nextOffset ??
                            data().passage.nextOffset,
                        )}
                      >
                        More results <Icon name="arrow-right" />
                      </a>
                    </Show>
                  </div>
                </section>
              </div>
              }>{(_url) => <MushafReader initial={data()}/>}</Show>
            }
          >
            {url => <Show when={data().tafsirReader} fallback={<SharhPassage data={data()} url={String(url)} />}><TafsirPassage data={data()} url={String(url)}/></Show>}
          </Show>
        }
      >
        <Show
          when={selected() && !data().readingPage}
          fallback={
            <Show when={data().heading || data().readingPage} fallback={<Show when={path().endsWith("/introduction")} fallback={<HadithToc data={data()} />}><BookIntroduction data={data()}/></Show>}>
              <HadithChapter data={data().readingPage || data()} focusNumber={data().readingPage && String(selected().num)} sectionUrl={data().readingPageUrl} url={result()?.pageUrl || path() + loc.search} />
            </Show>
          }
        >
          <HadithDetail data={data()} />
        </Show>
      </Show>
    </>
  );
}

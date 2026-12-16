import { headingAtLine } from "../../shared/track-visible-heading";
import { introductionReadingLine } from "../reader/introduction-position";
import { createIntroductionNavigation, IntroductionArticles, IntroductionMenu, introductionMetadata, IntroductionRail } from "../reader/book-introduction";
import { readingOutline } from "./reading-outline";
import { editorEnabled } from "../admin/content-editor";
import { readerResource, segmentLoader } from "../admin/reader-refresh";
import { hadithContext } from "../../shared/structured-data";
import { PageMetadata, latestRevision, PageUpdated } from "../../shared/page-metadata";
import { CountPill } from "../../shared/count-pill";
import { BookPage } from "../reader/book-page";
import { searchBookContext } from "../search/search-book-context";
import { formatHeadingNumber } from "../reader/book-heading-number";
import { BookHeadingMenu, ReaderSectionsMenu } from "../reader/book-heading-menu";
import { SourceHeadingRail } from "../reader/source-heading-rail";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { BookBreadcrumbs, ChapterHeading, chapterNumber } from "../reader/book-headings";
import { HadithCard, passageHasLanguage } from "./hadith-card";
import { createReaderLanguage, LanguageColumns, type ColumnLanguage } from "./language-columns";
import { HadithDetails, metadataSections } from "./hadith-details";
import { publishBookPagination } from "../reader/book-pagination";

import { BookPrint } from "./book-print";
import {
  For,
  Show,
  createSignal,
  createMemo,
  createEffect,
  type JSX,
  onMount,
  onCleanup,
} from "solid-js";
import { Navigate, useBeforeLeave } from "@solidjs/router";
import { load, type Row } from "../../shared/data";
import { getRequestEvent, isServer } from "solid-js/web";
import { Icon } from "../../shared/icon";
const n = (value: unknown) => Number(value);
const label = (r: Row) =>
  r.title_en ||
  { 1: "Chapter", 2: "Section", 3: "Subsection" }[Number(r.level)] ||
  "Section";
export { HadithToc } from "./hadith-contents";
export function HadithDetail(p: { data: Row }) {
  const d = () => p.data,
    b = () => d().book,
    g = () => d().opinions || [...(d().legacyGrades || []), ...(d().grades || [])],
    sections = () => metadataSections(d());
  const editableSection = (id: string) => ["grades","narrators","explanations","similar"].includes(id) && b().type === "hadith" && editorEnabled("item", d().item.id);
  const showSection = (id: string, entries?: readonly Row[]) => entries?.length || (id === "similar" && d().similarPath) || editableSection(id);
  const number = () => d().item.displayNumber || d().item.num;
  const reference = () => b().shortName_en + " " + number();
  const modified = () => latestRevision([d().item.lastfixed]);
  const [active, setActive] = createSignal("reading");
  const sectionTitle = () => sections().find(([id]) => id === active())?.[1] || (active() === "comments" ? "Reflection" : "Hadith");
  onMount(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const targets = document.querySelectorAll<HTMLElement>("#reading, #reading > article #comments, #reading > .hadith-details > section");
      let current = "reading";
      for (const target of targets) {
        if (target.getBoundingClientRect().top > 150) break;
        current = target.id;
      }
      // A short final section can reach the bottom of the page before its top reaches the sticky bar.
      if (destination && Array.from(targets).includes(destination)) {
        const bounds = destination.getBoundingClientRect();
        if (bounds.top < innerHeight && bounds.bottom > 150) current = destination.id;
      }
      setActive(current);
    }
    function scroll() { if (!frame) frame = requestAnimationFrame(update); }
    // Sharḥ previews can grow above a section after the browser follows its anchor.
    let destination: HTMLElement | null = null;
    const trackFragment = (hash: string) => {
      destination = document.getElementById(hash.slice(1));
      if (!destination?.closest("#reading")) destination = null;
      scroll();
    };
    const followFragment = () => trackFragment(location.hash);
    const releaseFragment = (event: Event) => {
      // Reopening the menu while an anchor scrolls should keep its destination highlighted.
      if (event.target instanceof Element && event.target.closest(".reader-section-nav")) return;
      destination = null;
    };
    const followLink = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
      if (link) trackFragment(link.hash);
    };
    const resize = new ResizeObserver(() => {
      destination?.scrollIntoView({ block: "start", behavior: "instant" });
      scroll();
    });
    document.querySelectorAll("#reading, #reading > .hadith-details > section").forEach(section => resize.observe(section));
    followFragment();
    update();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("hashchange", followFragment);
    document.addEventListener("click", followLink);
    for (const type of ["wheel", "pointerdown", "keydown"]) window.addEventListener(type, releaseFragment, { passive: true });
    onCleanup(() => {
      resize.disconnect();
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("hashchange", followFragment);
      document.removeEventListener("click", followLink);
      for (const type of ["wheel", "pointerdown", "keydown"]) window.removeEventListener(type, releaseFragment);
      cancelAnimationFrame(frame);
    });
  });
  return (
    <>
      <PageMetadata entity={{ "@type": "CreativeWork", "@id": "/" + b().alias + ":" + encodeURIComponent(number()) + "#passage",
        name: reference(), identifier: b().alias + ":" + number(), isPartOf: hadithContext(b(), d().context || []) }}
        title={[b().name_en + " " + number(), d().item.title_en || d().context?.at(-1)?.title_en].filter(Boolean).join(" — ")}
        description={reference() + ": " + (d().item.body_en || d().item.body || "")}
        path={"/" + b().alias + ":" + encodeURIComponent(number())} article modified={modified()} previous={d().previous} next={d().next} />
      <SectionMenu
        current={sectionTitle()}
        activeId={active()}
        links={[
          [b().shortName_en, "/" + b().alias],
          ...(d().context || []).map((h: Row) => [label(h), h.href]),
          ["Hadith", "#reading"],
          ["Reflection", "#comments"],
          ...sections()
            .filter(([id, , entries]) => showSection(id, entries))
            .map((s) => [s[1], "#" + s[0]]),
        ]}
      />
      <BookPage layout="detail" {...searchBookContext(b(), "b")} class="detail">
        <section class="col-lg" id="reading">
          <h1>
            {b().shortName_en} {d().item.displayNumber || d().item.num}
          </h1>
          <HadithCard
            full
            book={b()}
            item={d().item}
            grades={g().slice(0, 1)}
            context={d().context}
            also={d().also}
          />
          <Show when={d()} keyed>{report => <HadithDetails data={report} />}</Show>
          <div class="ui-toolbar d-flex flex-wrap align-items-center">
            <Show when={d().previous}>
              <a data-reader-prev href={d().previous}>
                Previous
              </a>
            </Show>
            <Show when={d().next}>
              <a data-reader-next href={d().next}>
                Next
              </a>
            </Show>
          </div>
          <PageUpdated date={modified()} />
        </section>
        <BookHeadingRail class="col-lg-3 hadith-detail-rail" label="Report contents" header={<>
          <a class="hadith-rail-book book-heading-kicker" href={"/" + b().alias}>{b().shortName_en}</a>
          <For each={d().context}>
            {(h) => (
              <a class={Number(h.level) === 1 ? "hadith-rail-chapter book-heading-group" : "book-heading-context"} href={h.href}>
                {n(h.h2 || h.h1)} {label(h)}
              </a>
            )}
          </For>
          </>}>
          <a aria-current={active() === "reading" ? "location" : undefined} href="#reading">Hadith</a>
          <a aria-current={active() === "comments" ? "location" : undefined} href="#comments">Reflection <CountPill>{d().item.commented || 0}</CountPill></a>
          <For each={sections()}>
            {([id, title, entries]) => (
              <Show when={showSection(id, entries)}>
                <a aria-current={active() === id ? "location" : undefined} href={"#" + id}>
                  {title} <Show when={id !== "similar" || !d().similarPath}><CountPill>{entries?.length || 0}</CountPill></Show>
                </a>
              </Show>
            )}
          </For>
        </BookHeadingRail>
      </BookPage>
    </>
  );
}
export function HadithChapter(p: { data: Row; url: string; focusNumber?: string; sectionUrl?: string }) {
  const canonical = () => {
    const q = new URLSearchParams(p.url.split("?")[1]);
    if (Number(p.data.heading.level) === 1) {
      q.delete("o");
      q.delete("passage");
    }
    return p.data.canonical + (q.size ? "?" + q : "");
  };
  return (
    <Show
      when={!p.data.canonical}
      fallback={<CanonicalChapter href={canonical()} />}
    >
      <Show when={p.url} keyed>
        {(url) => <ChapterStream initial={p.data} focusNumber={p.focusNumber} sectionUrl={p.sectionUrl} url={url} />}
      </Show>
    </Show>
  );
}
function CanonicalChapter(p: { href: string }) {
  if (isServer) {
    const event = getRequestEvent();
    if (event) {
      event.response.status = 301;
      event.response.headers.set("Location", p.href);
    }
    return null;
  }
  return <Navigate href={p.href} />;
}
function ChapterStream(p: { initial: Row; url: string; focusNumber?: string; sectionUrl?: string }) {
  type Segment = { url: string; data: Row };
  const [language, changeLanguage] = createReaderLanguage();
  const [segments, setSegments] = createSignal<Segment[]>([
      { url: p.sectionUrl || p.url, get data(){return p.initial;} },
    ]),
    [active, setActive] = createSignal(p.initial),
    [failed, setFailed] = createSignal<"previous" | "next">(),
    [loading, setLoading] = createSignal<"previous" | "next">();
  let root!: HTMLElement,
    sentinel!: HTMLDivElement,
    disposed = false;
  async function loadRail(chapter?: number) {
    try {
      const data = await readingOutline(p.initial, chapter);
      return { chapter, items: data.items as Row[], failed: false };
    } catch {
      return { chapter, items: [] as Row[], failed: true };
    }
  }
  const [chapters, { refetch: retryChapters }] = readerResource(
    () => p.initial.book.alias,
    () => loadRail(),
  );
  const introduction = () => !active().heading;
  const bookPath = () => "/" + p.initial.book.alias;
  const firstChapter = createMemo(() => chapters.latest?.items.find(item => item.href && item.hasReaderTarget !== false));
  function nextPage(data: Row) {
    if (data.heading) return data.next;
    if (data.nextOffset == null) return firstChapter()?.href;
    const params = new URLSearchParams(p.url.split("?")[1]);
    params.delete("o");
    params.set("offset", String(data.nextOffset));
    return bookPath() + "/introduction?" + params;
  }
  const streamNext = () => nextPage(segments().at(-1)!.data);
  const [sections, { refetch: retrySections }] = readerResource(
    () => active().heading ? Number(active().heading.h1) : false,
    (ch) => loadRail(ch),
    // The first section outline can arrive after the introduction has scrolled out of view.
    p.initial.heading ? undefined : { initialValue: { chapter: undefined, items: [], failed: false } },
  );
  // Keep the text mounted while the rail changes to a newly visible chapter.
  const currentSections = () =>
    active().heading && sections.latest?.chapter === Number(active().heading.h1)
      ? sections.latest
      : undefined;
  const flat = () =>
    !!currentSections() &&
    !currentSections()?.failed &&
    !currentSections()?.items.length;
  const railItems = (): Row[] =>
    flat() ? chapters.latest?.items || [] : currentSections()?.items.filter(h => h.hasReaderTarget !== false) || [];
  const chapterIndex = () =>
    (chapters.latest?.items || []).findIndex(
      (h: Row) => Number(h.h1) === Number(active().heading.h1),
    );
  const [activeId, setActiveId] = createSignal(Number(p.initial.heading?.id ?? 0));
  const selectedHeading = () => railItems().find(h => Number(h.id) === activeId()) || active().heading;
  const headingTitle = (h: Row) => h.title_en || h.title || label(h) + " " + chapterNumber(h).join(".");
  const menuHeadings = () => {
    const items = railItems();
    const current = active().heading;
    if (current.level === 1 && items.length && !flat())
      return [{ ...current, path: current.locationKey ? current.href : "/" + active().book.alias + "/" + n(current.h1) }, ...items];
    return items;
  };
  function railUrl(h: Row) {
    if (h.locationKey || h.level !== 3) return h.path;
    const size = active().pageSize || 50;
    const offset = Math.floor((h.itemOffset || 0) / size) * size;
    const params = new URLSearchParams(p.url.split("?")[1]);
    params.delete("offset");
    if (offset) params.set("o", String(offset));
    else params.delete("o");
    return (
      h.path.split("/").slice(0, 4).join("/") +
      (params.size ? "?" + params : "") +
      "#heading-" +
      h.id
    );
  }
  const introNavigation = createIntroductionNavigation(bookPath,
    () => segments().filter(s => !s.data.heading).flatMap(s => s.data.items),
    activeId, () => {
      const edge = segments().findLast(segment => !segment.data.heading);
      return edge?.data.nextOffset != null
        ? { href: nextPage(edge.data), title_en: "More introduction articles" }
        : firstChapter();
    });
  const pagination = () => introduction() ? introNavigation.pagination() : {
    chapterReader: true,
    previous: active().previous, previousTitle: active().previousTitle,
    next: nextPage(active()), nextTitle: active().nextTitle,
  };
  publishBookPagination(pagination);
  const readingTitle = () => {
    const { book, chapter, heading, offset, pageSize, nextOffset } = active();
    const pageNumber = Math.floor((offset || 0) / (pageSize || 50)) + 1;
    const ref =
      (heading.level > 1 ? "§" : "") + chapterNumber(heading).join(".");
    const titles = [
      chapter?.title_en || chapter?.title,
      heading.level > 1 && (heading.title_en || heading.title),
    ].filter(Boolean);
    return (
      book.shortName_en +
      " " +
      ref +
      (pageNumber > 1 || nextOffset ? ", pg. " + pageNumber : "") +
      (titles.length ? " | " + titles.join(": ") : "")
    );
  };
  const sectionDescription = () => {
    const { book, chapter, heading } = active();
    const names = [chapter?.title_en || chapter?.title, heading.level > 1 && (heading.title_en || heading.title)].filter(Boolean).join(": ");
    const shortened = names.length > 55 ? names.slice(0, 54).replace(/\s+\S*$/, "") + "..." : names;
    const ref = (heading.level > 1 ? "section " : "chapter ") + chapterNumber(heading).join(".");
    return "Read " + (book.name_en || book.shortName_en) + " " + ref + (shortened ? ", " + shortened : "") + ", with Arabic text, English translation, and source references.";
  };
  const metadata = createMemo(() => {
    const { book, heading, chapter, trail } = active();
    if (!heading) return introductionMetadata(book, bookPath());
    return {
      entity: hadithContext(book, trail || (Number(heading.level) === 1 || !chapter ? [heading] : [chapter, heading])),
      title: readingTitle(),
      description: sectionDescription(),
    };
  });
  const revision = () => latestRevision((active().items || []).map((r: Row) => r.lastfixed));
  const canonicalSection = () => {
    const segment = segments().find(s => s.data === active());
    // A numbered history link focuses a passage within the same reading page.
    const url = new URL(segment?.url || p.sectionUrl || p.url, "http://localhost");
    const query = new URLSearchParams();
    if (!url.searchParams.has("o") && url.searchParams.has("offset")) url.searchParams.set("o", url.searchParams.get("offset")!);
    for (const key of ["passage", "o", "limit"]) {
      const value = url.searchParams.get(key);
      if (value && !(key === "o" && value === "0")) query.set(key, value);
    }
    const path = url.pathname.split("/").map((part, index) => index >= 2 && /^\d+(?:\.\d+)?$/.test(part) ? formatHeadingNumber(part) : part).join("/");
    return path + (query.size ? "?" + query : "");
  };
  let entryDepth: number | undefined,
    entryUrl = p.url,
    bound = false;
  const browserPath = () => window.location.pathname + window.location.search;
  const ownsEntry = () =>
    !disposed &&
    bound &&
    browserPath() === entryUrl &&
    window.history.state?._depth === entryDepth;
  // The first page can be entered via the section URL or ?o=0.
  const pageKey = (url: string) => {
    const [path, query] = url.split("?");
    const params = new URLSearchParams(query);
    if (params.has("offset")) {
      params.set("o", params.get("offset")!);
      params.delete("offset");
    }
    if (params.has("o") && Number(params.get("o")) === 0) params.delete("o");
    params.sort();
    return path + (params.size ? "?" + params : "");
  };
  const nodeFor = (url: string) =>
    root.querySelector<HTMLElement>(`[data-section-url="${CSS.escape(url)}"]`);
  let prependResize: ResizeObserver | undefined;
  const releasePrepend = () => {
    prependResize?.disconnect();
    prependResize = undefined;
  };
  const loadSegment=segmentLoader();
  async function extend(direction: "previous" | "next", navigate = false) {
    const previous = direction === "previous";
    const edge = previous ? segments()[0] : segments().at(-1)!;
    let dest = previous
      ? (!navigate && edge.data.previousStream) || edge.data.previous
      : streamNext();
    if (dest?.endsWith("/introduction")) return;
    if (
      !ownsEntry() ||
      loading() ||
      !dest ||
      segments().some((s) => pageKey(s.url) === pageKey(dest))
    )
      return;
    setLoading(direction);
    setFailed(undefined);
    try {
      let data = await loadSegment("/pages" + dest);
      if (data.canonical) {
        dest = data.canonical;
        if (segments().some((s) => pageKey(s.url) === pageKey(dest))) return;
        data = await loadSegment("/pages" + dest);
      }
      if (!ownsEntry()) return;
      // A prepend can remove the repeated chapter title above the old section.
      // Measure a heading or passage that survives that change.
      const chunk = previous && !navigate ? nodeFor(edge.url) : null;
      const anchor = chunk?.querySelector<HTMLElement>(
        ':scope > .chapter-heading-block:not([data-reading-level="1"]), :scope > .hadith-record',
      ) || chunk;
      const top = anchor?.getBoundingClientRect().top;
      const next = { url: dest, data };
      setSegments((s) => (previous ? [next, ...s] : [...s, next]));
      if (navigate) nodeFor(dest)?.scrollIntoView({ behavior: "instant" });
      else if (anchor && top != null) {
        const restore = () => {
          if (!ownsEntry()) return;
          const delta = anchor.getBoundingClientRect().top - top;
          if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
        };
        restore();
        // Actions and introductions can finish rendering after the insertion.
        const inserted = nodeFor(dest);
        releasePrepend();
        if (inserted) {
          prependResize = new ResizeObserver(restore);
          prependResize.observe(inserted);
        }
      }
    } catch {
      if (!disposed) setFailed(direction);
    } finally {
      if (!disposed) setLoading(undefined);
    }
  }
  function rememberPosition() {
    if (!ownsEntry()) return;
    const url = browserPath();
    const chunk = nodeFor(url === p.url && p.sectionUrl ? p.sectionUrl : url);
    if (!chunk) return;
    const top = chunk.getBoundingClientRect().top;
    window.history.replaceState(
      { ...window.history.state, chapterPosition: { url, top } },
      "",
    );
  }
  useBeforeLeave((event) => {
    rememberPosition();
    if (
      typeof event.to === "number" ||
      new URL(event.to, window.location.href).pathname !==
        window.location.pathname ||
      new URL(event.to, window.location.href).search !== window.location.search
    )
      bound = false;
  });
  onMount(() => {
    let frame = 0,
      bindFrame = 0;
    let fragment: HTMLElement | null = null;
    const readingGestures = ["wheel", "pointerdown", "keydown", "touchstart", "touchmove"];
    const releasePosition = () => {
      fragment = null;
      releasePrepend();
    };
    const alignFragment = () => {
      if (ownsEntry())
        fragment?.scrollIntoView({ block: "start", behavior: "instant" });
    };
    const resize = new ResizeObserver(alignFragment);
    resize.observe(root);
    for (const type of readingGestures)
      window.addEventListener(type, releasePosition, { passive: true });
    const hashTarget = () => {
      const id = window.location.hash.slice(1);
      if (!id) return null;
      const target = document.getElementById(id);
      if (target || p.initial.book.type !== "sirah") return target;
      // Keep older section footnote links usable after unifying the two reader entry paths.
      return document.getElementById(id.replace(/^(fn(?:ref)?)-hadith-/, "$1-sirah-"));
    };
    const bindEntry = () => {
      if (browserPath() !== p.url || disposed) return;
      entryDepth = window.history.state?._depth;
      bound = true;
      if (window.location.hash || (p.focusNumber && window.history.state?.chapterPosition?.url !== p.url)) {
        fragment = hashTarget() || (p.focusNumber ? document.getElementById(p.focusNumber) : null);
        if (fragment) requestAnimationFrame(alignFragment);
      }
    };
    bindEntry();
    if (!bound) bindFrame = requestAnimationFrame(bindEntry);
    const pop = () => {
      releasePrepend();
      // Same-document footnote navigation can add a history entry while this reader is mounted.
      if (browserPath() === entryUrl && window.location.hash) {
        entryDepth = window.history.state?._depth;
        bound = true;
        fragment = hashTarget();
        if (fragment) requestAnimationFrame(alignFragment);
      } else if (!ownsEntry()) bound = false;
    };
    window.addEventListener("popstate", pop);
    window.addEventListener("hashchange", pop);
    const track = () => {
      frame = 0;
      if (!ownsEntry()) return;
      let current = segments()[0];
      for (const [i, el] of [
        ...root.querySelectorAll<HTMLElement>("[data-section-url]"),
      ].entries()) {
        if (el.getBoundingClientRect().top > innerHeight * 0.3) break;
        current = segments()[i];
      }
      setActive(current.data);
      if (current.data.heading) {
        // A continuation repeats the parent title above its first report.
        const continuation = current.data.itemOrder === "canonical" && current.data.offset > 0;
        let headingId = Number(continuation ? current.data.items[0].canonicalHeadingId : current.data.heading.id);
        const chunk = root.querySelector<HTMLElement>(
          `[data-section-url="${CSS.escape(current.url)}"]`,
        );
        for (const heading of chunk?.querySelectorAll<HTMLElement>(
          continuation ? ".hadith-record[data-reading-heading]" : "[data-reading-heading]",
        ) || []) {
          if (heading.getBoundingClientRect().top > innerHeight * 0.3) break;
          // Section streams can begin with their parent chapter's contextual title.
          if (heading.dataset.readingLevel == null || Number(heading.dataset.readingLevel) >= Number(current.data.heading.level))
            headingId = Number(heading.dataset.readingHeading);
        }
        setActiveId(headingId);
      }
      let visibleUrl = current.url === p.sectionUrl ? p.url : current.url;
      if (!current.data.heading) {
        const articles = nodeFor(current.url)?.querySelectorAll<HTMLElement>("[data-article-url]");
        if (articles?.length) {
          const article = headingAtLine(articles, introductionReadingLine(articles[0]));
          setActiveId(Number(article.dataset.articleId));
          if (scrollY > 0) visibleUrl = article.dataset.articleUrl!;
        }
      }
      if (entryUrl !== visibleUrl) {
        window.history.replaceState(window.history.state, "", visibleUrl);
        entryUrl = visibleUrl;
      }
      if (
        sentinel.getBoundingClientRect().top < innerHeight + 500 &&
        failed() !== "next"
      )
        void extend("next");
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(track);
    };
    // Only an upward reading gesture loads pages above this entry. Browser restoration,
    // following a footnote and the page arrows also scroll, and must keep their exact target.
    const nearStart = () => window.scrollY < 200 && failed() !== "previous";
    const wheel = (event: WheelEvent) => {
      if (event.deltaY < 0 && nearStart()) void extend("previous");
    };
    let touchY = 0;
    const touchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY || 0;
    };
    const touchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY || 0;
      if (y > touchY && nearStart()) void extend("previous");
      touchY = y;
    };
    root.addEventListener("wheel", wheel, { passive: true });
    root.addEventListener("touchstart", touchStart, { passive: true });
    root.addEventListener("touchmove", touchMove, { passive: true });
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && failed() !== "next")
          void extend("next");
      },
      { rootMargin: "500px" },
    );
    const restored = window.history.state?.chapterPosition;
    if (restored?.url === p.url && !window.location.hash) {
      requestAnimationFrame(() => {
        const chunk = ownsEntry() && nodeFor(p.sectionUrl || p.url);
        if (chunk)
          window.scrollBy({
            top: chunk.getBoundingClientRect().top - restored.top,
            behavior: "instant",
          });
      });
    }
    window.addEventListener("pagehide", rememberPosition);
    // A short introduction page can leave the sentinel inside the observer margin.
    // Recheck it when another article page or the first reading link becomes available.
    createEffect(() => {
      const edge = segments().at(-1)!;
      if (edge.data.heading || streamNext()) obs.observe(sentinel);
      onCleanup(() => obs.unobserve(sentinel));
    });
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    onCleanup(() => {
      disposed = true;
      releasePrepend();
      obs.disconnect();
      cancelAnimationFrame(bindFrame);
      resize.disconnect();
      for (const type of readingGestures)
        window.removeEventListener(type, releasePosition);
      root.removeEventListener("wheel", wheel);
      root.removeEventListener("touchstart", touchStart);
      root.removeEventListener("touchmove", touchMove);
      window.removeEventListener("popstate", pop);
      window.removeEventListener("hashchange", pop);
      window.removeEventListener("pagehide", rememberPosition);
      window.removeEventListener("scroll", scroll);
      cancelAnimationFrame(frame);
    });
  });
  return (
    <>
      <PageMetadata {...metadata()} path={canonicalSection()} previous={pagination().previous} next={pagination().next} modified={revision()} />
      <Show when={!introduction()} fallback={<IntroductionMenu navigation={introNavigation} />}>
        <BookHeadingMenu current={headingTitle(selectedHeading())} activeId={activeId()} items={menuHeadings()}
          href={railUrl} canOpen={p.initial.contentsHref ? () => true : undefined} loading={sections.loading || chapters.loading} tools={<BookPrint book={p.initial.book} page={active()}/>} />
      </Show>
      <Show when={currentSections()?.failed || chapters.latest?.failed}>
        <p role="alert" class="text-center">
          Book navigation could not load.{" "}
          <button
            onClick={() => {
              if (currentSections()?.failed) void retrySections();
              if (chapters.latest?.failed) void retryChapters();
            }}
          >
            Try again
          </button>
        </p>
      </Show>
      <BookPage layout="reader" {...searchBookContext(active().book, "b")}
        class={p.initial.heading ? "chapter-stream" : "chapter-stream book-introduction"}
        ref={root}
        data-active-previous={pagination().previous}
        data-active-next={pagination().next}
      >
        <section class="col-lg">
          <Show when={!introduction()}><h1 class="visually-hidden">{metadata().title}</h1></Show>
          <Show when={segments()[0].data.previous}>
            <a
              classList={{ "visually-hidden-focusable chapter-stream-continuation": failed() !== "previous" }}
              data-reader-prev
              href={segments()[0].data.previous}
              onClick={(e) => {
                if (
                  e.metaKey ||
                  e.ctrlKey ||
                  e.shiftKey ||
                  e.altKey ||
                  e.currentTarget.pathname.endsWith("/introduction")
                )
                  return;
                e.preventDefault();
                void extend("previous", true);
              }}
            >
              {failed() === "previous"
                ? "Retry loading the previous page"
                : <><Icon name="chevron-left" /> Previous</>}
            </a>
          </Show>
          <For each={segments()}>
            {(segment, index) => (
              <Show when={segment.data.heading} fallback={
                <div data-section-url={segment.url}>
                  <IntroductionArticles language={language()} onLanguageChange={changeLanguage} data={segment.data} url={segment.url} continuation={index() > 0} />
                </div>
              }>
                <ChapterPage
                  url={segment.url}
                  language={language()}
                  onLanguageChange={changeLanguage}
                  data={segment.data}
                  focusNumber={segment.url === p.sectionUrl ? p.focusNumber : undefined}
                  showChapter={
                    index() === 0 ||
                    segments()[index() - 1]?.data.chapter?.id !==
                      segment.data.chapter?.id
                  }
                />
              </Show>
            )}
          </For>
          <div ref={sentinel}>
            <Show when={loading()}>
              <span role="status">Loading {loading()} page… </span>
            </Show>
            <Show when={streamNext()}>
              <a
                classList={{ "visually-hidden-focusable chapter-stream-continuation": failed() !== "next" }}
                data-reader-next
                href={streamNext()}
                onClick={(e) => {
                  if (
                    e.metaKey ||
                    e.ctrlKey ||
                    e.shiftKey ||
                    e.altKey ||
                    e.currentTarget.pathname.endsWith("/introduction")
                  )
                    return;
                  e.preventDefault();
                  void extend("next", true);
                }}
              >
                {failed() === "next"
                  ? "Retry loading the next section"
                  : "Next"}
              </a>
            </Show>
          </div>
          <PageUpdated date={revision()} />
        </section>
        <Show when={!introduction()} fallback={
          <IntroductionRail book={active().book} base={bookPath()} next={firstChapter()}
            navigation={introNavigation} />
        }>
          <SourceHeadingRail book={active().book} bookHref={active().contentsHref} chapter={active().chapter} heading={active().trail ? selectedHeading() : active().heading}
            items={railItems()} activeId={activeId()} href={railUrl} flat={flat()} inPage={!active().contentsHref}
            previous={chapters.latest?.items[chapterIndex()-1]} next={chapters.latest?.items[chapterIndex()+1]} />
        </Show>
      </BookPage>
    </>
  );
}
function SectionMenu(p: { current: string; activeId: string; links: string[][] }) {
  return (
    <ReaderSectionsMenu label="Sections" name="Hadith sections" current={p.current} activeId={p.activeId}>
      <table class="hadith-sections-list"><tbody>
        <For each={p.links}>{([title, href]) => (
          <tr aria-current={href === "#" + p.activeId ? "location" : undefined}>
            <td><a href={href}>{title}</a></td>
          </tr>
        )}</For>
      </tbody></table>
    </ReaderSectionsMenu>
  );
}

function ChapterPage(p: { url: string; data: Row; showChapter: boolean; focusNumber?: string; language?: ColumnLanguage; onLanguageChange: (language?: ColumnLanguage) => void }) {
  const book = () => p.data.book,
    heading = () => p.data.heading,
    chapter = () => p.data.chapter || heading();
  const section = () => Number(heading().level) >= 2;
  const breadcrumbs = () => <BookBreadcrumbs book={book()} href={p.data.contentsHref || "/" + book().alias} canonical={!!p.data.contentsHref && book().alias !== "index"}
    headings={p.data.trail || (section() ? [chapter(), heading()] : [chapter()])}
    headingHref={h => h.locationKey ? h.href : "/" + book().alias + "/" + chapterNumber(h).join("/")} />;
  const sequence = createMemo(() => {
    const items: Row[] = p.data.items || [];
    const children: Row[] = p.data.subheadings || [];
    const before = new Map<number, Row[]>(),
      tail: Row[] = [];
    for (const sub of children) {
      if (
        sub.level === 3 &&
        !Number(sub.count) &&
        !sub.explanations?.length &&
        !items.some((r) => Number(r.readingHeadingId) === Number(sub.id))
      )
        continue;
      const pos = items.findIndex(
        (r) =>
          (sub.level === 2 && Number(sub.h2) === Number(r.readingH2)) ||
          Number(r.readingHeadingId) === Number(sub.id) ||
          String(r.displayNumber || r.num) === String(sub.start),
      );
      if (pos < 0) {
        if (
          !sub.start &&
          !sub.count &&
          sub.explanations?.length &&
          !p.data.nextOffset
        )
          tail.push(sub);
        continue;
      }
      if (!before.has(pos)) before.set(pos, []);
      before.get(pos)!.push(sub);
    }
    return { items, before, tail };
  });
  const showChapterIntro = () =>
    !p.data.offset &&
    (!section() || Number(chapter().firstSection) === Number(heading().h2));
  const continued = () => Number(p.data.offset) > 0 || (!p.data.trail && !!sequence().items[0]?.h3);
  const displayedHeadings = () => [
    ...(p.showChapter && showChapterIntro() ? [chapter()] : []),
    ...(section() && !continued() ? [heading()] : []),
    ...Array.from(sequence().before.values()).flat(),
    ...sequence().tail,
  ];
  const firstNote = () => displayedHeadings().find(h => h.intro_en || h.intro);
  const hasLanguage = (suffix: string) => displayedHeadings().some(h => h["intro" + suffix] ||
    h.explanations?.some((entry: Row) => entry["text" + suffix])) ||
    sequence().items.some(item => passageHasLanguage(item, suffix));
  const languageControls = () => (
    <Show when={hasLanguage("_en") && hasLanguage("")}>
      <LanguageColumns keepLastVisible label="Section text languages" only={p.language} onChange={p.onLanguageChange} />
    </Show>
  );
  const introControls = (h: Row) => <Show when={h.id === firstNote()?.id}>{languageControls()}</Show>;
  return (
    <section
      data-section-url={p.url}
      classList={{
        "chapter-hide-en-notes": p.language === "ar" && hasLanguage(""),
        "chapter-hide-ar-notes": p.language === "en" && hasLanguage("_en"),
      }}
    >
      <Show when={p.showChapter} fallback={breadcrumbs()}>
        <ChapterHeading
          book={book()}
          language={p.language} heading={chapter()}
          contextOnly={!showChapterIntro()}
          languageControls={() => introControls(chapter())}
        >
          {breadcrumbs()}
        </ChapterHeading>
      </Show>
      <Show when={section()}>
        <ChapterHeading
          book={book()}
          language={p.language} heading={heading()}
          languageControls={() => introControls(heading())}
          continued={continued()}
        />
      </Show>
      <For each={sequence().items}>
        {(r, i) => (
          <>
            <For each={sequence().before.get(i())}>
              {(sub) => (
                <ChapterHeading
                  book={book()}
                  language={p.language} heading={sub}
                  languageControls={() => introControls(sub)}
                  hideTitle={
                    sub.level === 3 &&
                    book().type === "sirah" &&
                    !!(r.title || r.title_en) &&
                    r.readingHeadingId === sub.id
                  }
                />
              )}
            </For>
            <Show when={i() === 0 && !firstNote()}>{languageControls()}</Show>
            <HadithCard book={r.originBook || book()} canonicalBook={r.originBook && book()} item={r} context={p.data.trail ? r.originalSections : (section() ? [chapter(), heading()] : [chapter(), ...(p.data.subheadings || []).filter((h:Row) => Number(h.level) === 2 && Number(h.h2) === Number(r.readingH2))])} chapter sectionLanguage={p.language} linkedPassage={p.focusNumber === String(r.num)} />
          </>
        )}
      </For>
      <For each={sequence().tail}>
        {(sub) => <ChapterHeading book={book()} language={p.language} heading={sub} languageControls={() => introControls(sub)} />}
      </For>
      <Show
        when={
          !sequence().items.length &&
          !sequence().tail.length &&
          !heading().explanations?.length
        }
      >
        <p>This is an empty {section() ? "section" : "chapter"}.</p>
      </Show>
    </section>
  );
}

import { BookContentsTabs } from "../reader/book-contents-tabs";
import { readerResource } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { FilterSearch } from "../../shared/filter-search";
import { createLocationBookmarks } from "../account/location-bookmark";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { batch, createEffect, onCleanup, createMemo, createSignal, For, Show } from "solid-js";
import { json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { coveredSurahs, coveredDivisions, firstCoveredRange, isReverseSurahOrder, type TafsirRanges } from "../../../../shared/tafsir-order";

const modes = { juz: "Juz/Siparas", surahs: "Surahs", manzils: "Manzils" };
type Mode = keyof typeof modes;
const keys = Object.keys(modes) as Mode[];
export type TocView = {
  mode: Mode;
  filter: string;
  expanded: number[];
  collapsedMatches: number[];
};

export function normalizeContentFilter(value: string) {
	return (value || '')
		.toString()
		.normalize('NFKD')
		.toLocaleLowerCase()
		.replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu, '')
		.replace(/\p{M}/gu, '')
		.replace(/[أإآٱ]/gu, 'ا')
		.replace(/ى/gu, 'ي')
		.replace(/[ʿʾʻʼ'’`]/gu, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function truncate(text: string, limit: number) {
  return text?.length > limit ? text.slice(0, limit) + "…" : text;
}

// The published TOC lists subsection 3 before 2 in these two passages.
const publishedSubsectionOrder: Record<string, number[]> = {
  "2/10": [1, 3, 2],
  "10/2": [1, 3, 2],
};

function orderedChildren(surah: number, section: number, children: Row[]) {
  const selected = children.filter(child => child.section === section);
  const order = publishedSubsectionOrder[surah + "/" + section];
  if (!order) return selected;
  const rank = (child: Row) => {
    const i = order.indexOf(child.subsection);
    return i < 0 ? order.length : i;
  };
  return selected.sort((a, b) => rank(a) - rank(b));
}

export function createQuranToc(enabled: () => boolean, work?: Row, initialMode?: string | null) {
  const LocationBookmark = createLocationBookmarks(enabled);
  const commentary = work?.ranges ? work : undefined;
  const reverse = !!commentary && isReverseSurahOrder(commentary.book);
  const coverage: TafsirRanges | undefined = reverse && commentary?.localSource ? commentary.ranges : undefined;
  const base = commentary ? "/quran/tafsir/" + encodeURIComponent(commentary.book.slug)
    : work ? "/quran/" + encodeURIComponent(work.book.alias) : "/quran";
  function passageHref(surah: number, ayah: number, section: string | number, end = ayah) {
    if (!commentary) return base + "/" + surah + "/" + section;
    const start = ayah || 1;
    const range = firstCoveredRange(commentary.ranges, surah, start, end || start);
    return base + "/quran:" + surah + ":" + (range ? range[0] + (range[1] > range[0] ? "-" + range[1] : "") : start);
  }
  const [data] = readerResource(enabled, () => json("/reader/quran/contents"));
  const [mode, setMode] = createSignal<Mode>(keys.includes(initialMode as Mode) ? initialMode as Mode : reverse ? "surahs" : "juz");
  const surahs = createMemo<Row[]>(() => {
    const all: Row[] = data()?.surahs || [];
    if (!commentary?.localSource) return reverse ? all.slice().reverse() : all;
    const byNumber = new Map(all.map(s => [Number(s.number), s]));
    return coveredSurahs(commentary.ranges, reverse).flatMap(n => byNumber.get(n) ?? []);
  });
  function surahHref(n: number) {
    const start = coverage ? coverage[n]?.[0]?.[0] : data()?.sections[n]?.[0]?.start;
    return passageHref(n, start || 1, 1);
  }
  const [filter, setFilter] = createSignal("");
  const [expanded, setExpanded] = createSignal(new Set<number>());
  const [collapsedMatches, setCollapsedMatches] = createSignal(new Set<number>());
  function changeFilter(value: string) {
    setFilter(value);
    setCollapsedMatches(new Set<number>());
  }
  const needle = () => normalizeContentFilter(filter());
  const rows = createMemo(() => {
    const d = data();
    if (!d) return [];
    if (mode() === "surahs") return surahs().map(s => {
      const n = Number(s.number);
      const passages: Row[] = (d.sections[n] || []).flatMap((section: Row) =>
        [section, ...orderedChildren(n, section.section, d.subsections[n] || [])])
        .filter((h: Row) => !coverage || firstCoveredRange(coverage, n, h.start, h.end));
      const href = surahHref(n);
      return { n, label: "Surah " + n, title: s.title, href, links: [{ ...s, href }], passages };
    });
    const juz = mode() === "juz";
    const divisions: (Row & { start: string; end: string })[] = juz ? d.juz : d.manzil;
    const groups = coverage ? coveredDivisions(divisions, coverage, reverse) : divisions.map(division => ({
      division, passages: Object.entries(division.quran_verse_mapping).map(([n, range]) =>
        ({surah: Number(n), ayah: parseInt(String(range)) || 1})),
    }));
    const byNumber = new Map(surahs().map(s => [Number(s.number), s]));
    return groups.map(({division, passages}) => {
      const n = Number(division.num);
      const links: Row[] = passages.flatMap(({surah:chapter, ayah}) => {
        const s = byNumber.get(chapter);
        if (!s) return [];
        const section = d.sections[chapter]?.find((s: Row) => s.start <= ayah && ayah <= s.end);
        return [{ ...s, href: passageHref(chapter, ayah, section?.section || 1) }];
      });
      return { n, division, label: (juz ? "Juz " : "Manzil ") + n, title: juz ? division.title : d.surahs.find((s: Row) => Number(s.number) === Number(division.startSurah))?.title,
        href: coverage ? links[0]?.href : base + "/" + (juz ? "juz/" : "manzil/") + n, links, passages: [] };
    }).filter((r: Row) => r.links.length);
  });
  const headingMatches = (r: Row) => normalizeContentFilter([r.label, r.title, ...r.links.map((s: Row) => s.title_en)].join(" ")).includes(needle());
  const matchingPassages = (r: Row) => headingMatches(r) ? r.passages : r.passages.filter((s: Row) =>
    normalizeContentFilter([s.title_en, s.title, "P" + s.section + (s.subsection ? "." + s.subsection : ""), r.n + ":" + s.start + "-" + s.end].join(" ")).includes(needle()));
  const visible = createMemo<Row[]>(() => rows().filter((r: Row) => headingMatches(r) || matchingPassages(r).length));
  const intros = () => mode() === "surahs" ? (work?.introductions || []).filter((r: Row) =>
    normalizeContentFilter(["Ci", r.title_en || "Introduction by the author", r.title || "مقدمة المؤلف"].join(" ")).includes(needle())) : [];
  const introHref = (r: Row) => base + "/introduction" + (work!.introductions.length > 1 ? "#article-" + r.h2 : "");
  const [current, setCurrent] = createSignal(1);
  createEffect(() => {
    if (!enabled() || !visible().length) return;
    const table = document.getElementById("toc-" + mode());
    if (!table) return;
    let frame = 0;
    let lastChapter: number | undefined;
    const update = () => {
      frame = 0;
      const headings = Array.from(table.querySelectorAll<HTMLElement>("[data-chapter]"));
      const focus = Math.max(96, window.innerHeight * .28);
      let selected = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top > focus) break;
        selected = heading;
      }
      if (!selected) return;
      const chapter = Number(selected.dataset.chapter);
      if (chapter === lastChapter) return;
      setCurrent(chapter);
      lastChapter = chapter;

    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    onCleanup(() => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    });
  });
  const search = () => (
    <FilterSearch label={"Search " + mode()}
      placeholder={"Search " + mode()} value={filter()} onChange={changeFilter} />
  );
  const open = (r: Row) => needle()
    ? matchingPassages(r).length > 0 && !collapsedMatches().has(r.n)
    : expanded().has(r.n);
  function toggle(n: number) {
    const filtered = !!needle();
    const next = new Set(filtered ? collapsedMatches() : expanded());
    if (next.has(n)) next.delete(n); else next.add(n);
    if (filtered) setCollapsedMatches(next); else setExpanded(next);
  }
  return {
    base,
    ready: () => !!data(),
    isFiltered: () => !!needle(),
    view: (): TocView => ({ mode: mode(), filter: filter(), expanded: [...expanded()], collapsedMatches: [...collapsedMatches()] }),
    restore: (view: TocView) => batch(() => {
      setMode(view.mode);
      setFilter(view.filter);
      setExpanded(new Set(view.expanded));
      setCollapsedMatches(new Set(view.collapsedMatches));
    }),
    firstHref: () => {
      const first = surahs()[0];
      return first && surahHref(Number(first.number));
    },
    MobileSearch: () => <div class="d-lg-none" data-toc-mobile-tools>{search()}</div>,
    Contents: () => <>
      <BookContentsTabs id="quran-toc-view-tabs" labels={modes} selected={mode()} onSelect={setMode} />
      <Show when={!work}><div class="d-lg-none" data-toc-mobile-tools>{search()}</div></Show>
      <section role="tabpanel" aria-labelledby={"toc-tab-" + mode()} id={"toc-view-" + mode()}>
        <h2 class="ux-section-title">{modes[mode()]}</h2>
        <Show when={!work}><ContentEditor kind="book" id={data()?.bookId} label="Quran book details"/></Show>
        <table class="table ux-toc-table" id={"toc-" + mode()}><tbody>
          <For each={intros()}>{(r: Row) => <tr class="chapter">
            <td>Ci</td><td><InlineText kind="heading" id={r.id} field="title_en"><a href={introHref(r)}>{r.title_en || "Introduction by the author"}</a></InlineText> <ContentEditor kind="heading" id={r.id} label="introduction"/></td>
            <td lang="ar" dir="rtl"><InlineText kind="heading" id={r.id} field="title"><a href={introHref(r)}>{r.title || "مقدمة المؤلف"}</a></InlineText></td>
          </tr>}</For>
          <For each={visible()}>{r => <>
            <tr class="chapter" data-chapter={r.n}>
              <td><Show when={mode() === "surahs"} fallback={<a href={r.href}>{r.label}</a>}>
                <button class="toc-expand-btn" aria-label={(open(r) ? "Hide" : "Show") + " sections for " + r.label} aria-expanded={open(r)}
                  onClick={() => toggle(r.n)}><Icon name={open(r) ? "chevron-down" : "chevron-right"} /></button> {r.label}
              </Show></td>
              <td class="quran-juz-surah-list">
                <Show when={r.division?.id}><LocationBookmark label={"Bookmark " + r.label}
                  location={{id:Number(r.division.id), metadata:{
                    type:"quran-range", ref:(mode() === "juz" ? "juz:" : "manzil:") + r.n,
                    title:r.label, titleAr:r.division.title, startRef:"quran:" + r.division.start,
                    url:(work && !commentary ? base : "") + "/quran:" + r.division.start,
                  }}} /></Show>
                <For each={r.links}>{(s: Row, i) => <>
                {i() > 0 && <span class="text-body-secondary fw-normal"> · </span>}
                <span class="quran-juz-surah-link"><span class={"quran-revelation-icon quran-revelation-icon-" + s.revelation} role="img" aria-label={s.revelation === "madani" ? "Madani" : "Makki"}/>
                  <InlineText kind="heading" id={s.id} field="title_en"><a href={s.href}>{s.title_en}</a></InlineText></span>
              </>}</For><ContentEditor kind="heading" id={mode() === "surahs" ? r.links[0]?.id : r.division?.editingId} label={r.label}/></td>
              <td lang="ar" dir="rtl"><InlineText kind="heading" id={mode() === "surahs" ? r.links[0]?.id : r.division?.editingId} field="title"><a href={r.href}>{r.title}</a></InlineText></td>
            </tr>
            <Show when={open(r)}><For each={matchingPassages(r)}>{(s: Row) => {
              const ref = s.section + (s.subsection ? "." + s.subsection : "");
              const href = passageHref(r.n, s.start, ref.replace(".", "/"), coverage ? s.end : s.start);
              return <tr class="toc-section-row" classList={{"toc-subsection-row": !!s.subsection}}>
                <td class="toc-outline-cell">P{ref} {r.n}:{s.start}{s.end > s.start ? "-" + s.end : ""}</td>
                <td class="toc-outline-cell"><InlineText kind="heading" id={s.id} field="title_en"><a href={href}>{truncate(s.title_en, 75)}</a></InlineText> <ContentEditor kind="heading" id={s.id}/></td>
                <td lang="ar" dir="rtl"><InlineText kind="heading" id={s.id} field="title"><a href={href}>{truncate(s.title, 150)}</a></InlineText></td>
              </tr>;
            }}</For></Show>
          </>}</For>
        </tbody></table>
        <Show when={needle() && !visible().length && !intros().length}><p role="status">No matching entries.</p></Show>
      </section>
    </>,
    Rail: () => <BookHeadingRail class={"quran-toc-rail col-lg-3" + (work ? "" : " book-rail d-none d-lg-block")} contents label="Book contents" listClass={work ? undefined : "ux-menu-list d-block"}
      title="Book contents" header={search()}>
      <For each={intros()}>{(r: Row) => <a href={introHref(r)}>{r.title_en || r.title || "Introduction by the author"}</a>}</For>
      <For each={visible()}>{r =>
        <a href={r.href} aria-current={current() === r.n ? "location" : undefined}>{work && mode() === "surahs" ? r.n : r.label}{mode() === "surahs" && " " + r.links[0].title_en} <span class="ms-auto" lang="ar" dir="rtl">{r.title}</span></a>
      }</For>
    </BookHeadingRail>
  };
}

import { articleHref, IntroductionArticleRows, IntroductionLink, IntroductionOutline, matchingArticles } from "../reader/introduction-outline";
import { normalizeContentFilter, type OutlineKey } from "../reader/book-outline-row";
import { trackVisibleHeading } from "../../shared/track-visible-heading";
import { BookContentsTabs } from "../reader/book-contents-tabs";
import { readerResource } from "../admin/reader-refresh";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { FilterSearch, InlineFilter } from "../../shared/filter-search";
import { createLocationBookmarks } from "../account/location-bookmark";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { batch, createEffect, onCleanup, createMemo, createSignal, For, Show } from "solid-js";
import { json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { coveredSurahs, coveredDivisions, firstCoveredRange, isReverseSurahOrder, type TafsirRanges } from "../../../../shared/tafsir-order";

function RevelationIcon(p: { revelation?: string }) {
  return <Show when={p.revelation}>
    <span class={"quran-revelation-icon quran-revelation-icon-before quran-revelation-icon-" + p.revelation}
      role="img" aria-label={p.revelation === "madani" ? "Madani" : "Makki"} />
  </Show>;
}

const modes = { juz: "Juz/Siparas", surahs: "Surahs", manzils: "Manzils", intros: "Surah Intros" };
type Mode = keyof typeof modes;
const keys = Object.keys(modes) as Mode[];

function tabLabel(full: string, short: string) {
  return <><span class="d-lg-none">{short}</span><span class="d-none d-lg-inline">{full}</span></>;
}

export type TocView = {
  mode: Mode;
  filter: string;
  expanded: OutlineKey[];
  collapsedMatches: OutlineKey[];
};

export { normalizeContentFilter };

function truncate(text: string, limit: number) {
  return text?.length > limit ? text.slice(0, limit) + "…" : text;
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
  const [expanded, setExpanded] = createSignal(new Set<OutlineKey>());
  const [collapsedMatches, setCollapsedMatches] = createSignal(new Set<OutlineKey>());
  function changeFilter(value: string) {
    setFilter(value);
    setCollapsedMatches(new Set<OutlineKey>());
  }
  const needle = () => normalizeContentFilter(filter());
  const rows = createMemo(() => {
    const d = data();
    if (!d || mode() === "intros") return [];
    if (mode() === "surahs") return surahs().map(s => {
      const n = Number(s.number);
      const passages: Row[] = (d.sections[n] || []).flatMap((section: Row) =>
        [section, ...(d.subsections[n] || []).filter((child: Row) => child.section === section.section)])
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
      return { n, division, label: juz ? "Juz " + n : division.title_en, title: division.title,
        href: coverage ? links[0]?.href : base + "/" + (juz ? "juz/" : "manzil/") + n, links, passages: [] };
    }).filter((r: Row) => r.links.length);
  });
  const headingMatches = (r: Row) => normalizeContentFilter([r.label, r.title, ...r.links.map((s: Row) => s.title_en)].join(" ")).includes(needle());
  const matchingPassages = (r: Row) => headingMatches(r) ? r.passages : r.passages.filter((s: Row) =>
    normalizeContentFilter([s.title_en, s.title, "P" + s.section + (s.subsection ? "." + s.subsection : ""), r.n + ":" + s.start + "-" + s.end].join(" ")).includes(needle()));
  const visible = createMemo<Row[]>(() => rows().filter((r: Row) => headingMatches(r) || matchingPassages(r).length));
  const intros = createMemo(() => {
    if (mode() === "intros" || (work && mode() !== "surahs")) return [];
    if (work) return matchingArticles(work.introductions, needle());
    const query = normalizeContentFilter("Surah Introductions مقدمات السور").includes(needle()) ? "" : needle();
    return matchingArticles(data()?.introductions, query);
  });
  // Introductions cover the whole Quran, even in a commentary with partial coverage.
  const revelationBySurah = createMemo(() => new Map<number, string>(
    (data()?.surahs || []).map((s: Row) => [Number(s.number), s.revelation]),
  ));
  const introIcon = (r: Row) => <RevelationIcon revelation={revelationBySurah().get(Number(r.sourceH2 ?? r.h2))} />;
  const articles = createMemo<Row[]>(() => mode() === "intros"
    ? matchingArticles(data()?.introductions, needle()) : []);
  const [current, setCurrent] = createSignal<string>();
  createEffect(() => {
    if (!enabled() || (!visible().length && !intros().length && !articles().length)) return;
    const table = document.getElementById("toc-" + mode());
    if (!table) return;
    onCleanup(trackVisibleHeading(
      () => table.querySelectorAll<HTMLElement>("[data-chapter]"),
      row => setCurrent(row.dataset.chapter),
      () => Math.max(96, window.innerHeight * .28),
      table,
    ));
  });
  const contentsFilter = {
    get label() { return "Search " + (mode() === "intros" ? "surahs" : mode()); },
    get value() { return filter(); },
    onChange: changeFilter,
  };
  // Create each label inside its tab so reading the keys does not consume hydration IDs.
  const tabs = () => <BookContentsTabs id="quran-toc-view-tabs" selected={mode()} onSelect={setMode}
    labels={{ ...modes,
      get juz() { return tabLabel(modes.juz, "Juz"); },
      get intros() { return tabLabel(modes.intros, "Intros"); },
    }} />;
  const isOpen = (n: OutlineKey) => needle() ? !collapsedMatches().has(n) : expanded().has(n);
  const open = (r: Row) => isOpen(r.n) && (!needle() || matchingPassages(r).length > 0);
  function toggle(n: OutlineKey) {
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
    Contents: () => <>
      {work ? <InlineFilter mobile {...contentsFilter}>{tabs()}</InlineFilter> : <>
        {tabs()}
        <div class="d-lg-none" data-toc-mobile-tools><FilterSearch {...contentsFilter} /></div>
      </>}
      <section role="tabpanel" aria-labelledby={"toc-tab-" + mode()} id={"toc-view-" + mode()}>
        <h2 class="ux-section-title">{modes[mode()]}</h2>
        <Show when={!work}><ContentEditor kind="book" id={data()?.bookId} label="Quran book details"/></Show>
        <table class="table ux-toc-table" id={"toc-" + mode()}><tbody>
          <IntroductionArticleRows compact trackArticles base="/quran" items={articles()}
            englishPrefix={introIcon} />
          <IntroductionOutline compact englishPrefix={work ? undefined : introIcon} base={base} items={intros()} open={isOpen("introduction")} toggle={() => toggle("introduction")} />
          <For each={visible()}>{r => <>
            <tr class="chapter" data-chapter={r.n}>
              <td><Show when={mode() === "surahs"} fallback={<InlineText kind="heading" id={mode() === "manzils" ? r.division?.editingId : undefined} field="title_en"><a href={r.href}>{r.label}</a></InlineText>}>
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
                <span class="quran-juz-surah-link"><RevelationIcon revelation={s.revelation} />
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
        <Show when={needle() && !visible().length && !intros().length && !articles().length}><p role="status">No matching entries.</p></Show>
      </section>
    </>,
    Rail: () => <BookHeadingRail class={"quran-toc-rail col-lg-3" + (work ? "" : " book-rail d-none d-lg-block")} contents label="Book contents" listClass={work ? undefined : "ux-menu-list d-block"}
      title="Book contents" filter={work ? contentsFilter : undefined} header={!work && <FilterSearch {...contentsFilter} />}>
      <For each={articles()}>{r =>
        <a href={articleHref("/quran", r)} aria-current={current() === String(r.h2) ? "location" : undefined}>
          {r.h2} {r.title_en} <span class="ms-auto" lang="ar" dir="rtl">{r.title}</span>
        </a>
      }</For>
      <IntroductionLink base={base} items={intros()} active={current()} />
      <For each={visible()}>{r =>
        <a href={r.href} aria-current={current() === String(r.n) ? "location" : undefined}>{work && mode() === "surahs" ? r.n : r.label}{mode() === "surahs" && " " + r.links[0].title_en} <span class="ms-auto" lang="ar" dir="rtl">{r.title}</span></a>
      }</For>
    </BookHeadingRail>
  };
}

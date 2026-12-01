import { Title, Meta } from "@solidjs/meta";
import { useLocation, useNavigate } from "@solidjs/router";
import { createEffect, createMemo, createResource, createSignal, ErrorBoundary, For, onCleanup, onMount, Show } from "solid-js";
import { json, type Row } from "../../shared/data";
import { html } from "../../shared/text";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { BookHeadingRail } from "../reader/book-heading-rail";
import { broad, quranSources, SearchFilters, toggleFilter, type Filter, type Section } from "./search-filters";
import "./search-results.css";

const filterKeys = ["b", "tafsir", "book", "corpus", "category"];
const kinds: Record<string,string> = {quran:"Quran · Ayah", translation:"Quran · Translation", tafsir:"Tafsir", hadith:"Hadith", sharh:"Sharh", sirah:"History & Sirah", intro:"Introduction"};
type ResultPage = {items:Row[]; total:number; nextOffset:number|null};

function SearchResult(p: {row: Row}) {
  const r = p.row;
  const article = r.corpus === "community";
  const kind = article ? (r.url.startsWith("/blog/") ? "Blog · Article" : "Community · Article") : kinds[r.corpus] || r.corpus;
  return <article class="search-result" data-result-kind={r.corpus}>
    <header class="search-result-header"><span class="ux-pill">{kind}</span>
      <Show when={r.author}><span dir="auto">{r.author}</span></Show>
      <Show when={r.publishedAt}><time datetime={r.publishedAt}>{new Date(r.publishedAt).toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"})}</time></Show>
    </header>
    <Show when={!article}><div class="search-result-reference">
      <a href={r.url}>{r.book} <bdi>{r.reference}</bdi></a>
      <Show when={r.corpus === "hadith"}><HadithDetailLink href={r.url}/></Show>
    </div></Show>
    <Show when={r.ayahs?.length}><p class="search-result-ayahs" lang="ar" dir="rtl"><For each={r.ayahs}>{(v:Row) => <>
      {v.text} <a href={"/quran:" + v.ref} aria-label={"Quran " + v.ref}>{Number(v.ref.split(":")[1]).toLocaleString("ar-EG")}</a>{" "}
    </>}</For></p></Show>
    <div class="search-result-columns">
      <For each={r.fragments?.length ? r.fragments : [{lang:r.titleEn ? "en" : "ar",html:""}]}>{(f:Row) => <section lang={f.lang} dir={f.lang === "en" ? "ltr" : "rtl"}>
        <Show when={f.lang === "en" ? r.titleEn : f.lang === "ar" ? r.titleAr : ""}>{title => <h2><a href={r.url} dir="auto">{title()}</a></h2>}</Show>
        <Show when={f.html}><div class="search-result-excerpt" innerHTML={html(f.html)}/></Show>
      </section>}</For>
    </div>
  </article>;
}

function ResultStream(p: {endpoint:string; previous?:string}) {
  const [first, {refetch}] = createResource(() => json(p.endpoint) as Promise<ResultPage>);
  const [pages,setPages] = createSignal<ResultPage[]>([]);
  const [busy,setBusy] = createSignal(false), [error,setError] = createSignal(false);
  const next = () => (pages().at(-1) || first())?.nextOffset;
  let disposed = false, sentinel!: HTMLDivElement;
  onCleanup(() => { disposed = true; });
  async function more() {
    const offset = next();
    if (offset == null || busy()) return;
    setBusy(true); setError(false);
    try {
      const url = new URL(p.endpoint,location.origin);
      url.searchParams.set("offset",String(offset));
      const data = await json(url.pathname + url.search);
      if (!disposed) setPages(prev => [...prev,data]);
    } catch { if (!disposed) setError(true); }
    finally { if (!disposed) setBusy(false); }
  }
  onMount(() => {
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && !error()) void more();
    },{rootMargin:"180px"});
    observer.observe(sentinel);
    onCleanup(() => observer.disconnect());
  });
  return <><ErrorBoundary fallback={(_,reset) => <p role="alert">Unable to load search results. <button class="ux-text-action" onClick={() => {void refetch();reset();}}>Try again</button></p>}>
    <Show when={first()}>{data => <>
      <p class="search-results-count">{data().total.toLocaleString("en-US")} results found</p>
      <Show when={p.previous}><a href={p.previous}>Previous results</a></Show>
      <section aria-label="Search results" class="search-results-list">
        <For each={data().items}>{row => <SearchResult row={row}/>}</For>
        <For each={pages()}>{page => <For each={page.items}>{row => <SearchResult row={row}/>}</For>}</For>
      </section>
      <Show when={!data().items.length && next() == null && !pages().length}><p>No matching records.</p></Show>
      <Show when={next() != null}><button class="ux-secondary-action" disabled={busy()} onClick={more}>{busy() ? "Loading…" : error() ? "Retry loading results" : "Load more results"}</button></Show>
    </>}</Show></ErrorBoundary><div ref={sentinel} aria-hidden="true"/></>;
}

function RecentSearches(p:{href:string}) {
  const [recent,setRecent] = createSignal<string[]>([]);
  createEffect(() => {
    const current = p.href;
    try {
      const key="hadithdb.recentSearches.v1", history:string[] = [], seen = new Set<string>();
      for (const value of [current,...JSON.parse(localStorage.getItem(key) || "[]")]) {
        const url = new URL(value,location.origin), q = url.searchParams.get("q")?.trim().toLowerCase();
        if (url.origin !== location.origin || !["/","/quran"].includes(url.pathname) || !q || seen.has(q)) continue;
        seen.add(q); history.push(url.pathname + url.search);
        if (history.length === 6) break;
      }
      setRecent(history.slice(1));localStorage.setItem(key,JSON.stringify(history));
    } catch { setRecent([]); }
  });
  return <Show when={recent().length}><nav class="search-results-recent" aria-label="Recent searches">Recent searches
    <For each={recent()}>{href => <a class="ux-pill" href={href} dir="auto">{new URLSearchParams(href.split("?")[1]).get("q")}</a>}</For>
  </nav></Show>;
}

export function SearchResults() {
  const loc = useLocation(), go = useNavigate();
  const params = () => new URLSearchParams(loc.search), term = () => params().get("q") || "";
  const quran = () => loc.pathname.startsWith("/quran");
  const [catalog,{refetch}] = createResource(() => json("/search/filters") as Promise<Section[]>);
  const sections = () => catalog.error ? [] : catalog() || [];
  const selected = createMemo(() => filterKeys.flatMap(field => params().getAll(field).map(value => ({
    field,value,label: (field === "b" && broad.find(f => f.value === value)?.label) ||
      sections().filter(s => s.field === field || field === "book").flatMap(s => s.options).find(o => o.value === value)?.label || value
  }))));
  const [find,setFind] = createSignal(""), [open,setOpen] = createSignal(false);
  function withoutOffset() { const query=params();query.delete("o");query.delete("offset");return query; }
  function apply(filters:Filter[]) {
    const query = withoutOffset();
    for (const key of filterKeys) query.delete(key);
    for (const f of filters) query.append(f.field,f.value);
    go(loc.pathname + "?" + query);
  }
  const canSort = () => quran() || (selected().length > 0 && selected().every(f => f.field === "tafsir" || f.field === "b" && quranSources.includes(f.value)));
  const sortHref = (canonical:boolean) => {const query=withoutOffset();if (canonical) query.set("sort","canonical");else query.delete("sort");return loc.pathname+"?"+query;};
  const endpoint = () => {const query=params();query.set("view","results");if(canSort()) query.set("area","quran");else query.delete("area");return "/search?"+query;};
  const previous = () => {const query=withoutOffset(), offset=Number(params().get("offset") || params().get("o"));if (!(offset>0)) return;query.set("o",String(Math.max(0,offset-Number(query.get("limit") || 25))));return loc.pathname+"?"+query;};
  return <main class="search-results-layout ux-system">
    <Title>Search results for {term()} · IslamDB</Title><Meta name="robots" content="noindex"/>
    <div class="search-results-main">
      <header class="ux-page-heading search-results-heading"><h1 class="ux-page-title">Search results for “<bdi>{term()}</bdi>”</h1>
        <button class="ux-secondary-action" aria-haspopup="dialog" aria-controls="command-search-dialog" onClick={() => window.dispatchEvent(new Event("islamdb-edit-search"))}>Edit search</button>
      </header>
      <RecentSearches href={loc.pathname + "?" + withoutOffset()}/>
      <div class="search-results-summary"><div class="command-search-pills"><For each={selected()}>{f =>
        <button class="ux-pill ux-pill-removable" aria-label={"Remove "+f.label+" filter"} onClick={() => apply(selected().filter(x=>x!==f))}>{f.label}</button>
      }</For><Show when={selected().length}><button class="ux-text-action" onClick={() => apply([])}>Clear all</button></Show></div>
      <Show when={canSort()}><nav class="ux-view-selector" aria-label="Sort search results"><For each={["Relevance","Quran order"]}>{(label,i) =>
        <a class="ux-view-option" classList={{active:(params().get("sort")==="canonical")===!!i()}} aria-current={(params().get("sort")==="canonical")===!!i() ? "page" : undefined} href={sortHref(!!i())}>{label}</a>
      }</For></nav></Show></div>
      <Show when={endpoint()} keyed>{key => <ResultStream endpoint={key} previous={previous()}/>}</Show>
    </div>
    <BookHeadingRail class="search-results-rail" asideLabel="Search filters" label="Filter books and sources" listClass="search-results-filter-list" header={<>
      <h2 class="ux-rail-title">Search filters</h2>
      <button class="ux-secondary-action search-results-filter-toggle" aria-expanded={open()} aria-controls="search-results-filters" onClick={()=>setOpen(!open())}>Search filters</button>
    </>}>
      <div id="search-results-filters" classList={{open:open()}}><SearchFilters sections={sections()} find={find()} setFind={setFind}
        has={(field,value)=>selected().some(f=>f.field===field && f.value===value)} quran={quran()} error={catalog.error} retry={()=>refetch()}
        toggle={(option,section)=>apply(toggleFilter(selected(),sections(),option,section))}/></div>
    </BookHeadingRail>
  </main>;
}

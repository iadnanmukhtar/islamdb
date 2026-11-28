import { ItemTranslation } from "./item-translation";
import { BookPrint } from "./book-print";
import { ReadingActions } from "./reading-actions";
import {
  For,
  Show,
  createSignal,
  createResource,
  createMemo,
  onMount,
  onCleanup,
} from "solid-js";
import { Navigate, useLocation, useNavigate } from "@solidjs/router";
import { load, type Row } from "./data";
import { Markdown, html } from "./text";
import { getRequestEvent, isServer } from "solid-js/web";
import { PassageText } from "./passage-text";
import { Icon } from "./unlocked-shell";
const n = (value: unknown) => Number(value);
const digits = (s: string) =>
  s.replace(/\d/g, (c) => String.fromCharCode(1632 + Number(c)));
const label = (r: Row) =>
  r.title_en ||
  { 1: "Chapter", 2: "Section", 3: "Subsection" }[Number(r.level)] ||
  "Section";
export function HadithCard(p: {
  book: Row;
  item: Row;
  full?: boolean;
  grades?: Row[];
  also?: Row[];
  context?: Row[];
}) {
  const [en, setEn] = createSignal(true),
    [ar, setAr] = createSignal(true),
    [marks, setMarks] = createSignal(true);
  const r = () => p.item,
    num = () => String(r().displayNumber ?? r().num),
    ref = () => p.book.alias + ":" + num(),
    url = () => "/" + ref();
  function column(arabic: boolean) {
    const suffix = arabic ? "" : "_en",
      lang = arabic ? "ar" : "en";
    const body = () => r()["body" + suffix],
      chain = () =>
        p.full
          ? r()["chain" + suffix]
          : r().hdithNarrator?.["name" + suffix] ||
            r()["narrator" + suffix] ||
            "";
    return (
      <section lang={lang} dir={arabic ? "rtl" : "ltr"}>
        <div class="record-chain">
          <a href={url()}>
            {arabic
              ? (p.book.shortName || p.book.alias) + ":" + digits(num())
              : ref()}
          </a>{" "}
          – {chain()}
        </div>
        <PassageText
          lang={lang}
          prefix={"hadith-" + (r().virtualId || r().id) + "-" + lang}
          body={
            arabic && !marks()
              ? body()?.replace(/[\u064b-\u0652\u0670]/g, "")
              : body()
          }
          notes={r()["footnote" + suffix]}
        />
        <Markdown arabic={arabic} text={r()["note" + suffix]} />
        <small>
          {[
            r().hdithClassification?.attribution,
            ...(r().hdithClassification?.chainCategories || []),
          ]
            .filter(Boolean)
            .map((v) => v["title" + suffix])
            .join(" · ")}
        </small>
        <For each={p.grades || r().primaryGrades}>
          {(g) => (
            <small>
              {g["grade" + suffix]}{" "}
              {g["grader" + suffix] || g["shortName" + suffix]}
            </small>
          )}
        </For>
        <Show when={p.context?.length}>
          <a class="record-context" href={p.context!.at(-1)!.href}>
            §{" "}
            {p
              .context!.map((h) => h["title" + suffix])
              .filter(Boolean)
              .reverse()
              .join(arabic ? " في " : " in ")}
          </a>
        </Show>
        <Show when={!arabic && (p.also || r().virtualReferences)?.length}>
          <small>
            also in:{" "}
            <For each={p.also || r().virtualReferences}>
              {(b) => <a href={"/" + b.alias + ":" + b.num}>{b.alias} </a>}
            </For>
          </small>
        </Show>
      </section>
    );
  }
  return (
    <article class="hadith-record">
      <Show when={p.full}>
        <ItemTranslation type="hadith" id={r().id} />
      </Show>
      <div class="lang-tools">
        <For each={["English", "Arabic"]}>
          {(l, i) => {
            const visible = () => (i() ? ar() : en());
            return (
              <button
                aria-label={(visible() ? "Hide " : "Show ") + l}
                aria-pressed={visible()}
                onClick={() => {
                  if (i()) {
                    if (!en()) setEn(true);
                    setAr(!ar());
                  } else {
                    if (!ar()) setAr(true);
                    setEn(!en());
                  }
                }}
              >
                <Icon name={visible() ? "eye" : "eye-slash"} />
              </button>
            );
          }}
        </For>
      </div>
      <Show when={r().title_en}>
        <h2>{r().title_en}</h2>
      </Show>
      <div class="record-columns">
        <Show when={en()}>{column(false)}</Show>
        <Show when={ar()}>{column(true)}</Show>
      </div>
      <ReadingActions item={r()} book={p.book} full={p.full} />
      <details class="display-settings">
        <summary>Reading options</summary>
        <button
          aria-label="Vowel marks"
          aria-pressed={marks()}
          onClick={() => setMarks(!marks())}
        >
          Vowel marks
        </button>
      </details>
    </article>
  );
}
function outline(alias: string, chapter?: number) {
  return load(
    "/reader/hadith/" +
      encodeURIComponent(alias) +
      "/outline" +
      (chapter == null ? "" : "/" + chapter),
  );
}
function normalizeHeading(text: string) {
  return text
    .normalize("NFKD")
    .toLocaleLowerCase()
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/gu, "")
    .replace(/\p{M}/gu, "")
    .replace(/[أإآٱ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/[ʿʾʻʼ'’`]/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function matchesHeading(h: Row, query: string) {
  return normalizeHeading(
    [
      h.start,
      (h.level === 1 ? "C" : "S") +
        [h.h1, h.h2, h.h3].slice(0, h.level).map(n).join("."),
      h.title_en,
      h.title,
    ].join(" "),
  ).includes(query);
}
function TocRow(p: {
  row: Row;
  alias: string;
  filter: string;
  matches: Row[];
}) {
  const [open, setOpen] = createSignal(false);
  const [sub] = createResource(
    () => open() && !p.filter && n(p.row.h1),
    (ch) => outline(p.alias, ch as number),
  );
  function row(r: Row, root: boolean) {
    return (
      <tr>
        <td>{r.start}</td>
        <td>
          <Show when={root && r.firstSection != null}>
            <button
              aria-expanded={p.filter ? !!p.matches.length : open()}
              title={open() ? "Hide sections" : "Show sections"}
              aria-label={
                (open() ? "Hide" : "Show") + " sections for chapter " + n(r.h1)
              }
              onClick={() => setOpen(!open())}
            >
              <Icon name={open() ? "chevron-down" : "chevron-right"} />
            </button>
          </Show>
          {root ? "C" : "S"}
          {[r.h1, r.h2, r.h3].slice(0, r.level).map(n).join(".")}
        </td>
        <td>
          <a href={r.href}>{label(r)}</a>
        </td>
        <td lang="ar" dir="rtl">
          <a href={r.href}>{r.title}</a>
        </td>
      </tr>
    );
  }
  return (
    <>
      <Show
        when={!p.filter || matchesHeading(p.row, p.filter) || p.matches.length}
      >
        {row(p.row, true)}
      </Show>
      <Show when={open() || p.filter}>
        <For each={p.filter ? p.matches : sub()?.items}>
          {(h) => row(h, false)}
        </For>
      </Show>
    </>
  );
}
export function HadithToc(p: { data: Row }) {
  const go = useNavigate();
  const [items] = createResource(
      () => p.data.book.alias,
      (a) => outline(a),
    ),
    [filter, setFilter] = createSignal("");
  const book = () => p.data.book,
    chapters = () => items()?.items || [],
    intro = () => p.data.introduction;
  const term = () => normalizeHeading(filter());
  const [descendants] = createResource(
    () => (term() ? book().alias : false),
    (a) => load("/reader/hadith/" + a + "/outline/children"),
  );
  const matches = createMemo(() => {
    const groups = new Map<number, Row[]>();
    if (!term()) return groups;
    const parents = new Set(
      chapters()
        .filter((h: Row) => matchesHeading(h, term()))
        .map((h: Row) => n(h.h1)),
    );
    for (const h of descendants()?.items || []) {
      const key = n(h.h1);
      if (!parents.has(key) && !matchesHeading(h, term())) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(h);
    }
    return groups;
  });
  const found = (h: Row) =>
    !term() || matchesHeading(h, term()) || matches().has(n(h.h1));
  return (
    <>
      <nav class="subnav collection-nav" aria-label="Collection">
        <label class="collection-mobile">
          Collection
          <select
            aria-label="Collection"
            onChange={(e) => go(e.currentTarget.value)}
          >
            <option value="/books">Hadith</option>
            <option value="/quran/page/1">Mushaf</option>
            <option value="/quran/tafsir">Tafsir</option>
            <option value="/quran/translations">Translations</option>
            <option value="/sharh">Sharḥ</option>
            <option value="/books?type=sirah">History &amp; Sirah</option>
          </select>
        </label>
        <For
          each={[
            ["Mushaf", "/quran/page/1"],
            ["Tafsir", "/quran/tafsir"],
            ["Translations", "/quran/translations"],
            ["Hadith", "/books"],
            ["Sharḥ", "/sharh"],
            ["History & Sirah", "/books?type=sirah"],
          ]}
        >
          {([name, url]) => <a href={url}>{name}</a>}
        </For>
      </nav>
      <main class="hu-layout row g-0 hu-toc-layout ux-system">
        <section class="col-lg">
          <div class="hu-title">
            <h1>{book().name_en}</h1>
            <h1 lang="ar" dir="rtl">
              {book().name}
            </h1>
          </div>
          <input
            class="mobile-chapter-filter"
            type="search"
            placeholder="Search chapters"
            aria-label="Filter chapter table"
            value={filter()}
            onInput={(e) => setFilter(e.currentTarget.value)}
          />
          <div class="hu-title">
            <details>
              <summary>ⓘ Book details</summary>
              <p>
                {book().title_en}　{book().title}
                <br />
                {book().author_en}{" "}
                {book().death && "(d. " + book().death + " AH)"}
                <br />
                {book().author}
                <br />
                {[book().publisher, book().published_year, book().aqidah]
                  .filter(Boolean)
                  .join(" · ")}
                <br />
                Total ahadith:{" "}
                {Number(book().total || 0).toLocaleString("en-US")}
              </p>
              <Markdown text={book().description} />
            </details>
            <Show when={chapters()[0]}>
              <a class="ux-primary-action" href={chapters()[0].href}>
                Start reading
              </a>
            </Show>
          </div>
          <h2>Chapters</h2>
          <table class="hu-toc">
            <tbody>
              <Show when={intro()}>
                <tr>
                  <td />
                  <td>Ci</td>
                  <td>
                    <a href={"/" + book().alias + "/introduction"}>
                      {intro().title_en || "Introduction"}
                    </a>
                  </td>
                  <td dir="rtl">{intro().title}</td>
                </tr>
              </Show>
              <For each={chapters()}>
                {(r) => (
                  <TocRow
                    row={r}
                    alias={book().alias}
                    filter={term()}
                    matches={matches().get(n(r.h1)) || []}
                  />
                )}
              </For>
            </tbody>
          </table>
          <Show
            when={term() && !descendants.loading && !chapters().some(found)}
          >
            <p role="status">No matching entries.</p>
          </Show>
        </section>
        <aside class="col-lg-3">
          <h2>Book contents</h2>
          <input
            type="search"
            aria-label="Search chapters"
            placeholder="Search chapters"
            value={filter()}
            onInput={(e) => setFilter(e.currentTarget.value)}
          />
          <For each={chapters().filter(found)}>
            {(h) => (
              <a href={h.href}>
                {n(h.h1)} {label(h)}
              </a>
            )}
          </For>
        </aside>
      </main>
    </>
  );
}
export function HadithDetail(p: { data: Row }) {
  const d = () => p.data,
    b = () => d().book,
    g = () => [...(d().legacyGrades || []), ...(d().grades || [])],
    sections = () =>
      [
        ["grades", "Scholarly Grades", g()],
        ["narrators", "Chain of Narrators", d().narrators],
        ["also", "Also found in", d().also],
        ["explanations", "Explanations", d().explanations],
        ["definitions", "Definitions", d().definitions],
        ["similar", "Similar Hadiths", d().similar],
      ] as const;
  return (
    <>
      <SectionMenu
        current="Hadith"
        links={[
          ...(d().context || []).map((h: Row) => [label(h), h.href]),
          ["Hadith", "#reading"],
          ["Reflection", "#comments"],
          ...sections()
            .filter((s) => s[2]?.length)
            .map((s) => [s[1], "#" + s[0]]),
        ]}
      />
      <main class="hu-layout row g-0 detail">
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
          <For each={sections()}>
            {([id, title, entries]) => (
              <Show when={entries?.length}>
                <section id={id} class="hu-metadata">
                  <div class="hu-title">
                    <h2>{title}</h2>
                    <h2 lang="ar" dir="rtl">
                      {
                        {
                          grades: "أحكام المحدّثين",
                          narrators: "الإسناد",
                          also: "ورد أيضًا في",
                          explanations: "الشروح",
                          definitions: "غريب الحديث",
                          similar: "أحاديث مشابهة",
                        }[id]
                      }
                    </h2>
                  </div>
                  <span
                    id={
                      "hadith-metadata-" +
                      d().item.id +
                      "-" +
                      {
                        narrators: "isnad",
                        also: "also-found",
                        explanations: "sharh",
                        definitions: "gharib",
                        similar: "mushabihah",
                        grades: "grades",
                      }[id]
                    }
                  />
                  <Show when={id === "narrators" && d().isnad}>
                    <p dir="rtl" lang="ar" innerHTML={html(d().isnad)} />
                  </Show>
                  <For each={entries}>
                    {(r) => (
                      <div>
                        {id === "grades" ? (
                          <div class="hu-title">
                            {r.grade_en} ({r.grader_en || r.shortName_en}){" "}
                            <span dir="rtl">
                              {r.grade} ({r.grader || r.shortName})
                            </span>
                          </div>
                        ) : id === "narrators" ? (
                          <p dir="rtl">
                            <a href={r.source_url}>
                              {r.name_tashkil || r.name}
                            </a>
                            　{r.death_text}
                            <br />
                            {r.fullname}
                            <br />
                            {r.reliability} · {r.generation_name}
                          </p>
                        ) : id === "also" ? (
                          <a href={"/" + r.alias + ":" + r.num}>
                            {r.shortName_en} {r.num}
                          </a>
                        ) : id === "definitions" ? (
                          <details dir="rtl">
                            <summary>{r.matchedText || r.term}</summary>
                            {r.lexicon}
                            <For each={r.definitions}>
                              {(v) => (
                                <p>
                                  {v.book}　{v.content}
                                </p>
                              )}
                            </For>
                          </details>
                        ) : id === "similar" ? (
                          <HadithCard book={r} item={r} />
                        ) : (
                          <details id={"note-sharh-" + r.id} open>
                            <summary>
                              <a
                                href={
                                  d().sharh.find(
                                    (s: Row) => s.alias === r.alias,
                                  )?.href
                                }
                              >
                                {r.shortName_en}　{r.shortName}
                              </a>
                            </summary>
                            <PassageText
                              prefix={"sharh-" + r.id + "-en"}
                              lang="en"
                              body={r.text_en}
                            />
                            <PassageText
                              prefix={"sharh-" + r.id + "-ar"}
                              lang="ar"
                              body={r.text}
                            />
                          </details>
                        )}
                      </div>
                    )}
                  </For>
                </section>
              </Show>
            )}
          </For>
          <div class="tools d-flex flex-wrap align-items-center">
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
        </section>
        <aside class="col-lg-3">
          <small>{b().shortName_en}</small>
          <For each={d().context}>
            {(h) => (
              <a href={h.href}>
                {n(h.h2 || h.h1)} {label(h)}
              </a>
            )}
          </For>
          <a href="#reading">Hadith</a>
          <a href="#comments">Reflection</a>
          <For each={sections()}>
            {([id, title, entries]) => (
              <Show when={entries?.length}>
                <a href={"#" + id}>
                  {title} <b>{entries.length}</b>
                </a>
              </Show>
            )}
          </For>
        </aside>
      </main>
    </>
  );
}
export function HadithChapter(p: { data: Row; url: string }) {
  const location = useLocation();
  const canonical = () => {
    const q = new URLSearchParams(location.search);
    q.delete("o");
    q.delete("passage");
    return p.data.canonical + (q.size ? "?" + q : "");
  };
  return (
    <Show
      when={!p.data.canonical}
      fallback={<CanonicalChapter href={canonical()} />}
    >
      <Show when={p.url} keyed>
        {(url) => <ChapterStream initial={p.data} url={url} />}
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
function ChapterStream(p: { initial: Row; url: string }) {
  type Segment = { url: string; data: Row };
  const [segments, setSegments] = createSignal<Segment[]>([
      { url: p.url, data: p.initial },
    ]),
    [active, setActive] = createSignal(p.initial),
    [failed, setFailed] = createSignal(false);
  let root!: HTMLElement,
    sentinel!: HTMLDivElement,
    busy = false,
    disposed = false;
  const [rail] = createResource(
    () => Number(active().heading.h1),
    (ch) =>
      active().heading.level === 1
        ? outline(p.initial.book.alias)
        : outline(p.initial.book.alias, ch),
  );
  async function append() {
    const dest = segments().at(-1)?.data.next;
    if (busy || !dest || segments().some((s) => s.url === dest)) return;
    busy = true;
    setFailed(false);
    try {
      const data = await load("/pages" + dest);
      if (!disposed) setSegments((s) => [...s, { url: dest, data }]);
    } catch {
      if (!disposed) setFailed(true);
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    let frame = 0;
    const track = () => {
      frame = 0;
      let current = segments()[0];
      for (const [i, el] of [
        ...root.querySelectorAll<HTMLElement>("[data-section-url]"),
      ].entries()) {
        if (el.getBoundingClientRect().top > innerHeight * 0.3) break;
        current = segments()[i];
      }
      setActive(current.data);
      if (window.location.pathname + window.location.search !== current.url)
        window.history.replaceState(window.history.state, "", current.url);
      if (sentinel.getBoundingClientRect().top < innerHeight + 500 && !failed())
        void append();
    };
    const scroll = () => {
      if (!frame) frame = requestAnimationFrame(track);
    };
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !failed()) void append();
      },
      { rootMargin: "500px" },
    );
    obs.observe(sentinel);
    window.addEventListener("scroll", scroll, { passive: true });
    onCleanup(() => {
      disposed = true;
      obs.disconnect();
      window.removeEventListener("scroll", scroll);
      cancelAnimationFrame(frame);
    });
  });
  return (
    <>
      <SectionMenu
        current={"§" + n(active().heading.h2 || active().heading.h1)}
        links={(rail()?.items || []).map((h: Row) => [
          n(h.level === 1 ? h.h1 : h.h2) + " " + label(h),
          h.href,
        ])}
      />
      <main
        class="hu-layout row g-0 chapter-stream"
        ref={root}
        data-active-previous={active().previous}
        data-active-next={active().next}
      >
        <section class="col-lg">
          <BookPrint book={p.initial.book} heading={active().heading} />
          <Show when={segments()[0].data.previous}>
            <a data-reader-prev href={segments()[0].data.previous}>
              ‹ Previous
            </a>
          </Show>
          <For each={segments()}>
            {(s) => {
              const d = s.data,
                b = d.book,
                h = d.heading,
                c = d.chapter || h;
              return (
                <section data-section-url={s.url}>
                  <Show
                    when={
                      s === segments()[0] ||
                      segments()[segments().indexOf(s) - 1]?.data.chapter
                        ?.id !== c?.id
                    }
                  >
                    <div class="hu-title">
                      <h2>
                        {n(c.h1)}. {label(c)}
                      </h2>
                      <h2 dir="rtl" lang="ar">
                        {digits(String(n(c.h1)))}۔ {c.title}
                      </h2>
                    </div>
                  </Show>
                  <div class="record-context">
                    <a href={"/" + b.alias}>{b.shortName_en}</a> ›{" "}
                    <a href={"/" + b.alias + "/" + n(h.h1)}>
                      Chapter {n(h.h1)}
                    </a>{" "}
                    <Show when={h.level > 1}>
                      › <a href={s.url}>Section {n(h.h2)}</a>
                    </Show>
                  </div>
                  <div class="record-context" dir="rtl">
                    <a href={"/" + b.alias}>{b.shortName}</a> ›{" "}
                    <a href={"/" + b.alias + "/" + n(h.h1)}>
                      كتاب {digits(String(n(h.h1)))}
                    </a>{" "}
                    <Show when={h.level > 1}>
                      {" "}
                      › <a href={s.url}>باب {digits(String(n(h.h2)))}</a>
                    </Show>
                  </div>
                  <Show when={h.level > 1}>
                    <div class="hu-title section-title">
                      <h3>
                        {n(h.h1)}.{n(h.level === 1 ? h.h1 : h.h2)} {label(h)}
                      </h3>
                      <h3 lang="ar" dir="rtl">
                        {digits(n(h.h1) + "." + n(h.h2))} {h.title}
                      </h3>
                    </div>
                  </Show>
                  <div class="record-columns">
                    <Markdown text={h.intro_en} />
                    <Markdown arabic text={h.intro} />
                  </div>
                  <Show when={h.intro_en || h.intro}>
                    <ReadingActions
                      item={h}
                      book={b}
                      headingUrl={s.url.split("?")[0]}
                    />
                  </Show>
                  <For each={d.items}>
                    {(r) => <HadithCard book={b} item={r} />}
                  </For>
                </section>
              );
            }}
          </For>
          <div ref={sentinel}>
            <Show when={segments().at(-1)?.data.next}>
              <a
                data-reader-next
                href={segments().at(-1)!.data.next}
                onClick={(e) => {
                  e.preventDefault();
                  void append();
                }}
              >
                {failed() ? "Retry loading the next section" : "Next"}
              </a>
            </Show>
          </div>
        </section>
        <aside class="col-lg-3">
          <small>{active().book.shortName_en}</small>
          <a href={"/" + active().book.alias + "/" + n(active().heading.h1)}>
            {n(active().heading.h1)} {active().chapter?.title_en}
          </a>
          <For each={rail()?.items}>
            {(h) => (
              <a
                aria-current={
                  Number(h.h2) === Number(active().heading.h2)
                    ? "location"
                    : undefined
                }
                href={h.href}
              >
                {n(h.level === 1 ? h.h1 : h.h2)} {label(h)}
              </a>
            )}
          </For>
        </aside>
      </main>
    </>
  );
}
function SectionMenu(p: { current: string; links: string[][] }) {
  let menu!: HTMLDetailsElement;
  return (
    <nav class="reader-section-nav">
      <details ref={menu}>
        <summary>☷ Sections　{p.current}</summary>
        <div>
          <For each={p.links}>
            {([title, href]) => (
              <a href={href} onClick={() => (menu.open = false)}>
                {title}
              </a>
            )}
          </For>
        </div>
      </details>
    </nav>
  );
}

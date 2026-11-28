import { createResource, createSignal, For, Show } from "solid-js";
import { useNavigate } from "@solidjs/router";
import { load, type Row } from "./data";
import { PassageText } from "./passage-text";
import { Markdown } from "./text";
export function SharhPassage(p: {
  book: Row;
  entries: Row[];
  parent: Row;
  parentHref: string;
}) {
  const go = useNavigate(),
    chapter = () => p.parent.context?.[0],
    section = () => p.parent.context?.at(-1);
  const [sections] = createResource(
    () =>
      chapter() &&
      "/reader/hadith/" +
        p.parent.book.alias +
        "/outline/" +
        Number(chapter().h1),
    load,
  );
  const [heading] = createResource(
    () => section()?.href && "/pages" + section().href,
    load,
  );
  const home = () => "/sharh/" + p.book.alias + "?book=" + p.parent.book.alias;
  return (
    <main class="hu-layout row g-0 sharh-layout ux-system">
      <section class="col-lg">
        <Show
          when={p.parent.sharh?.length > 1}
          fallback={
            <p>
              {p.book.shortName_en} · {p.book.authorShortName_en}
            </p>
          }
        >
          <label class="translation-switch">
            Switch explanation{" "}
            <select
              aria-label="Commentary"
              onChange={(e) => go(e.currentTarget.value)}
            >
              <For each={p.parent.sharh}>
                {(source) => (
                  <option
                    selected={source.alias === p.book.alias}
                    value={source.href}
                  >
                    {source.shortName_en} ·{" "}
                    {source.authorShortName_en || source.shortName}
                  </option>
                )}
              </For>
            </select>
          </label>
        </Show>
        <Show when={chapter()}>
          {(c) => (
            <div class="hu-title">
              <h1>
                {Number(c().h1)}. {c().title_en}
              </h1>
              <h2 lang="ar" dir="rtl">
                {c().title}
              </h2>
            </div>
          )}
        </Show>
        <nav class="record-context">
          <a href={home()}>{p.book.shortName_en}</a>
          <For each={p.parent.context}>
            {(h) => (
              <>
                {" "}
                ›{" "}
                <a href={h.href}>
                  {h.level === 1
                    ? "Chapter " + Number(h.h1)
                    : "Section " + Number(h.h2)}
                </a>
              </>
            )}
          </For>
        </nav>
        <Show when={section()}>
          {(s) => (
            <div class="hu-title section-title">
              <a href={s().href}>
                {Number(s().h1)}.{Number(s().h2)} {s().title_en}
              </a>
              <a lang="ar" dir="rtl" href={s().href}>
                {s().title}
              </a>
            </div>
          )}
        </Show>
        <Show when={heading()?.heading?.intro || heading()?.heading?.intro_en}>
          <details>
            <summary>Introduction　 المقدمة</summary>
            <div class="record-columns">
              <Markdown text={heading()?.heading.intro_en} />
              <Markdown arabic text={heading()?.heading.intro} />
            </div>
          </details>
        </Show>
        <details class="parallel">
          <summary aria-label="Primary hadith">
            <span>
              Hadith: {p.parent.book.shortName_en} {p.parent.item.num}
            </span>
            <span lang="ar" dir="rtl">
              {p.parent.item.body}
            </span>
          </summary>
          <a href={p.parentHref}>Primary hadith</a>
          <div class="record-columns">
            <PassageText
              lang="en"
              prefix="parent-en"
              body={p.parent.item.body_en}
              notes={p.parent.item.footnote_en}
            />
            <PassageText
              lang="ar"
              prefix="parent-ar"
              body={p.parent.item.body}
              notes={p.parent.item.footnote}
            />
          </div>
        </details>
        <For each={p.entries}>
          {(r) => {
            const [english, setEnglish] = createSignal(true),
              [arabic, setArabic] = createSignal(true);
            return (
              <article class="hadith-record sharh-commentary">
                <div class="hu-title">
                  <a href={home()}>{p.book.shortName_en}</a>
                  <a lang="ar" dir="rtl" href={home()}>
                    {p.book.shortName}
                  </a>
                </div>
                <div class="record-columns">
                  <section>
                    <button
                      aria-label="Show English commentary"
                      aria-pressed={english()}
                      onClick={() => setEnglish(!english())}
                    >
                      ◉
                    </button>
                    <Show when={english()}>
                      <Markdown text={r.text_en} />
                    </Show>
                  </section>
                  <section dir="rtl">
                    <button
                      aria-label="Show Arabic commentary"
                      aria-pressed={arabic()}
                      onClick={() => setArabic(!arabic())}
                    >
                      ◉
                    </button>
                    <Show when={arabic()}>
                      <Markdown arabic text={r.text} />
                    </Show>
                  </section>
                </div>
              </article>
            );
          }}
        </For>
      </section>
      <aside class="book-rail col-lg-3">
        <strong>{p.parent.book.shortName_en}</strong>
        <For each={sections()?.items}>
          {(h) => (
            <a
              aria-current={section()?.href === h.href ? "page" : undefined}
              href={h.href}
            >
              {Number(h.h2)} {h.title_en || "Section"}
            </a>
          )}
        </For>
      </aside>
    </main>
  );
}

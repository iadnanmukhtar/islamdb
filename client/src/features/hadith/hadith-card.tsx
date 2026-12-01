import { For, Show, createSignal, type JSX } from "solid-js";
import { type Row } from "../../shared/data";
import { Markdown } from "../../shared/text";
import { PassageText } from "../reader/passage-text";
import { ReadingActions } from "../reader/reading-actions";
import { ItemTranslation } from "../reader/item-translation";
import { HadithDetailLink } from "./hadith-detail-link";
import { LanguageColumns, type ColumnLanguage } from "./language-columns";
const digits = (s: string) =>
  s.replace(/\d/g, (c) => String.fromCharCode(1632 + Number(c)));
export function passageHasLanguage(item: Row, suffix: string) {
  return ["title", "chain", "body", "footnote", "note", "narrator"].some(field => item[field + suffix]?.trim()) ||
    !!item.hdithNarrator?.["name" + suffix];
}
export function HadithCard(p: {
  book: Row;
  item: Row;
  full?: boolean;
  embedded?: boolean;
  chapter?: boolean;
  sectionLanguage?: ColumnLanguage;
  linkedPassage?: boolean;
  similar?: boolean;
  reminder?: boolean;
  contentsReminder?: boolean;
  grades?: Row[];
  also?: Row[];
  context?: Row[];
}) {
  const [only, setOnly] = createSignal<ColumnLanguage>();
  const language = () => p.chapter ? p.sectionLanguage : only();
  const en = () => language() !== "ar" || (p.chapter && !available("")),
    ar = () => language() !== "en" || (p.chapter && !available("_en"));
  const r = () => p.item,
    num = () => String(r().displayNumber ?? r().num),
    ref = () => p.book.alias + ":" + num(),
    url = () => "/" + ref();
  const showRuling = () => p.reminder || p.full || p.similar;
  const historyBook = () => p.book.type === "sirah";
  const bookReading = () => p.chapter || p.contentsReminder;
  const available = (suffix: string) =>
    !bookReading() || passageHasLanguage(r(), suffix);
  const showEnglish = () => en() && (available("_en") || !available(""));
  const bilingual = () => available("_en") && available("");
  const inlineRuling = () => showRuling() || p.chapter;
  const alsoIn = (): Row[] =>
    inlineRuling() && r().books
      ? String(r().books)
          .split(/[{}\s]+/)
          .filter(Boolean)
          .map((alias) => ({ alias }))
      : p.also || r().virtualReferences || [];
  function column(arabic: boolean, toolbar?: () => JSX.Element) {
    const suffix = arabic ? "" : "_en",
      lang = arabic ? "ar" : "en";
    const sourceNote = () => r()["footnote" + suffix];
    const plainChapterNote = () => p.chapter && !historyBook() && sourceNote()?.trim()
      && !/\[\^|\^\[/.test(sourceNote());
    const body = () => r()["body" + suffix],
      chain = () =>
        p.full || historyBook()
          ? r()["chain" + suffix]
          : r().hdithNarrator?.["name" + suffix] ||
            r()["narrator" + suffix] ||
            (p.chapter && r()["chain" + suffix]) || "";
    return (
      <section lang={lang} dir={arabic ? "rtl" : "ltr"}>
        <div class="hadith-narrator">
          <Show when={!arabic && p.similar && r().similarity != null}>
            <i class={"hadith-similarity bi bi-reception-" + Math.round((Number(r().similarity) - 0.5) * 8)} aria-label="Similarity rating" />{" "}
          </Show>
          <a href={url()} title={p.chapter ? r()["title" + suffix] || body() || chain() : undefined}>
            {arabic
              ? (p.book.shortName || p.book.alias) + ":" + digits(num())
              : ref()}
          </a>{" "}
          <Show when={!arabic && (!p.full || p.embedded) && !historyBook()}>
            <HadithDetailLink href={url()} />{" "}
          </Show>
          {chain() && <>– {chain()}</>}
        </div>
        <PassageText
          lang={lang}
          history={p.chapter && historyBook()}
          prefix={(p.chapter && historyBook() ? "sirah-" : "hadith-") + (r().virtualId || r().id) + "-" + lang}
          body={body()}
          preserveLines={p.chapter}
          notes={plainChapterNote() ? undefined : sourceNote()}
        />
        <Show when={plainChapterNote()}>
          <footer class="chapter-source-footnote" lang={lang} title="Ḥadīth Footnote">
            <Markdown arabic={arabic} text={sourceNote()} bookDescription preserveLines />
          </footer>
        </Show>
        <Show when={p.chapter} fallback={<Markdown arabic={arabic} text={r()["note" + suffix]} />}>
          <Show when={r().virtualId && r()["note" + suffix]?.trim()}>
            <aside class="chapter-virtual-note" lang={lang} title="Ḥadīth Note">
              <PassageText
                body={r()["note" + suffix]}
                lang={lang}
                prefix={`virtual-${r().virtualId}-${lang}-note`}
                preserveLines
              />
            </aside>
          </Show>
        </Show>
        <div class="hadith-card-footer">
          <Show when={!p.embedded}><small class="hadith-classification">
            {[
              r().hdithClassification?.attribution,
              ...(r().hdithClassification?.chainCategories || []),
            ]
              .filter(Boolean)
              .map((v) => v["title" + suffix])
              .join(" · ")}
          </small></Show>
          <For each={p.grades || r().primaryGrades}>
            {(g) => (
              <small class="hadith-grade">
                <Show when={inlineRuling() && r().legacyGradeColor}>
                  <i
                    class="reminder-grade-dot"
                    style={{ background: r().legacyGradeColor }}
                  />
                </Show>
                {g["grade" + suffix]}{" "}
                <Show when={g["grader" + suffix] || g["shortName" + suffix]}>
                  {(name) => inlineRuling()
                    ? <>(<span class="hadith-grader">{name()}</span>)</>
                    : name()}
                </Show>
              </small>
            )}
          </For>
          <Show when={(p.reminder || p.full) && p.context?.length}>
            <div class="reminder-context">
              §{" "}
              <For each={p.context?.slice().reverse()}>
                {(heading, index) => {
                  const title = () =>
                    heading["title" + suffix] ||
                    (heading.level === 1 ? "Chapter" : "Section");
                  const short = () =>
                    title().length > 30
                      ? title()
                          .slice(0, 29)
                          .replace(/\s+\S*$/, "") + "..."
                      : title();
                  return (
                    <>
                      {index() > 0 && (arabic ? " في " : " in ")}
                      <a href={heading.href} title={title()}>
                        {short()}
                      </a>
                    </>
                  );
                }}
              </For>
            </div>
          </Show>
          <Show when={!(p.reminder || p.full) && p.context?.length}>
            <a class="passage-context" href={p.context!.at(-1)!.href}>
              §{" "}
              {p
                .context!.map((h) => h["title" + suffix])
                .filter(Boolean)
                .reverse()
                .join(arabic ? " في " : " in ")}
            </a>
          </Show>
          <Show when={!arabic && alsoIn().length}>
            <small>
              also in:{" "}
              <For each={alsoIn()}>
                {(b) => (
                  <>
                    <a
                      href={
                        inlineRuling()
                          ? "/" + b.alias
                          : "/" + b.alias + ":" + b.num
                      }
                    >
                      {b.alias}
                    </a>{" "}
                  </>
                )}
              </For>
            </small>
          </Show>
          {toolbar?.()}
        </div>
      </section>
    );
  }
  function passage(toolbar?: () => JSX.Element) {
    return (
      <div class="passage-columns">
        <Show when={showEnglish()}>{column(false, toolbar)}</Show>
        <Show when={available("") && ar()}>{column(true, bookReading() && (!available("_en") || !en()) ? toolbar : undefined)}</Show>
      </div>
    );
  }
  return (
    <article
      id={p.chapter ? num().replace(/:/g, "-") : undefined}
      class="hadith-record"
      classList={{
        "reminder-record": p.reminder,
        "hadith-reading-record": showRuling(),
        "hadith-source-record": p.full,
        "hadith-similar-record": p.similar,
      }}
    >
      <Show when={p.full && !p.embedded}>
        <ItemTranslation type="hadith" id={r().id} />
      </Show>
      <Show when={!p.chapter && bilingual()}>
        <LanguageColumns label={historyBook() ? "Passage text languages" : "Hadith text languages"} only={only()} onChange={setOnly} />
      </Show>
      <Show when={r().title_en && en()}>
        <h2>{r().title_en}</h2>
      </Show>
      <Show when={(showRuling() || p.chapter) && ar() && r().title}>
        <h2 lang="ar" dir="rtl">
          {r().title}
        </h2>
      </Show>
      <Show when={!p.similar} fallback={passage()}>
        <ReadingActions
          detailHref={!historyBook() && !p.full && showEnglish() ? url() : undefined}
          chapter={p.chapter}
          linkedPassage={p.linkedPassage}
          item={r()}
          book={p.book}
          full={p.full}
          embedded={p.embedded}
          reminder={p.reminder}
          context={p.context}
          contentsReminder={p.contentsReminder}
          renderPassage={passage}
        />
      </Show>
    </article>
  );
}

import { chapterNumber } from "./book-heading-number";
export { chapterNumber } from "./book-heading-number";
import { For, Show, Suspense } from "solid-js";
import type { Row } from "../../shared/data";
import { ExplanationActions } from "../hadith/explanation-actions";
import { Explanation } from "../hadith/hadith-details";
import type { ColumnLanguage } from "../hadith/language-columns";
import { ReadingActions } from "./reading-actions";
import { PassageText } from "./passage-text";

const digits = (s: string) =>
  s.replace(/\d/g, (c) => String.fromCharCode(1632 + Number(c)));
export const headingLabel = (r: Row) =>
  r.title_en ||
  { 1: "Chapter", 2: "Section", 3: "Subsection" }[Number(r.level)] ||
  "Section";

export function BookBreadcrumbs(p: {book: Row; href: string; headings: Row[]; headingHref: (heading: Row) => string}) {
  return <nav class="passage-context chapter-breadcrumbs" aria-label="Reading location">
    <For each={["en","ar"]}>{lang => <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <a href={p.href} title={lang === "ar" ? p.book.breadcrumbTitle : p.book.name_en}>{lang === "ar" ? p.book.shortName : p.book.shortName_en}</a>
      <For each={p.headings}>{h => {
        const part = () => chapterNumber(h).at(-1)!;
        return <> &gt; <a href={p.headingHref(h)} title={lang === "ar" ? h.title : h.title_en}>{lang === "ar"
          ? (h.level === 1 ? "كتاب " : "باب ") + digits(part())
          : (h.level === 1 ? "Chapter " : "Section ") + part()}</a></>;
      }}</For>
    </div>}</For>
  </nav>;
}
export function ChapterHeading(p: {
  book: Row;
  heading: Row;
  headingHref?: string;
  bookmarkLocation?: {key: string; title: string};
  hideTitle?: boolean;
  commentary?: string;
  continued?: boolean;
  contextOnly?: boolean;
  language?: ColumnLanguage;
  languageControls?: () => import("solid-js").JSX.Element;
  children?: import("solid-js").JSX.Element;
}) {
  const h = () => p.heading;
  const numbers = () => chapterNumber(h());
  const url = () => p.headingHref || "/" + p.book.alias + "/" + numbers().join("/");
  const chapter = () => Number(h().level) === 1;
  const number = () => numbers().join(".");
  const arabicNumber = () => digits(numbers().join("۔"));
  const english = () =>
    h().title_en || (h().title ? "" : headingLabel(h()));
  const hasIntro = () =>
    !p.continued && !p.contextOnly && (h().intro_en || h().intro);
  const actions = () => (
    <ReadingActions item={h()} book={p.book} headingUrl={url()} bookmarkLocation={p.bookmarkLocation} headingOnly />
  );
  const inlineActions = () => <Show when={!hasIntro() || p.commentary}>{actions()}</Show>;
  const introduction = () => <>
        {p.languageControls?.()}
        <div class="chapter-introduction-panel">
          <div class="passage-columns chapter-introduction" id={(p.commentary ? p.commentary + "-" : "") + "note-intro-" + h().id}>
            <Show when={h().intro_en}>
              <section lang="en">
                <PassageText lang="en" preserveLines prefix={(p.commentary || "") + "toc-intro-" + h().id + "-en"} body={h().intro_en} />
              </section>
            </Show>
            <Show when={h().intro}>
              <section lang="ar" dir="rtl">
                <PassageText lang="ar" preserveLines prefix={(p.commentary || "") + "toc-intro-" + h().id + "-ar"} body={h().intro} />
              </section>
            </Show>
          </div>
          <Suspense fallback={<span role="status">Loading actions…</span>}>
            <ExplanationActions
              entryId={h().id}
              text={[h().intro_en, h().intro].filter(Boolean).join("\n\n")}
              introductionActions={p.commentary ? () => null : actions}
            />
          </Suspense>
        </div>
  </>;
  return (
    <div
      class="chapter-heading-block"
      data-reading-level={h().level}
      data-reading-heading={h().id}
      id={(p.commentary ? p.commentary + "-" : "") + "heading-" + h().id}
    >
      <Show when={!p.hideTitle}>
        <div class="passage-heading passage-section-heading">
          <Show when={english()}>
            <div class="chapter-heading-title" lang="en">
              <Show when={!chapter()}>{inlineActions()}</Show>
              <Show
                when={chapter()}
                fallback={
                  <h3>
                    <Show when={p.commentary} fallback={<>{number()} {english()}</>}><a href={url()}>{number()} {english()}</a></Show>{" "}
                    <Show when={p.continued}>
                      <small>(contd …)</small>
                    </Show>
                  </h3>
                }
              >
                <h2>
                  <a href={url()}>
                    {number()}. {english()}
                  </a>
                </h2>
              </Show>
              <Show when={chapter()}>{inlineActions()}</Show>
            </div>
          </Show>
          <Show when={h().title}><div class="chapter-heading-title" dir="rtl" lang="ar">
            <Show
              when={chapter()}
              fallback={
                <h3>
                  <Show when={p.commentary} fallback={<>{arabicNumber()} <span>{h().title}</span></>}><a href={url()}>{arabicNumber()} <span>{h().title}</span></a></Show>
                </h3>
              }
            >
              <h2>
                <a href={url()}>
                  {arabicNumber()}۔ {h().title}
                </a>
              </h2>
            </Show>
            <Show when={!english()}>{inlineActions()}</Show>
          </div></Show>
        </div>
      </Show>
      {p.children}
      <Show when={hasIntro()}>
        <Show when={p.commentary} fallback={introduction()}>
          <details class="sharh-introduction"><summary class="ui-disclosure-summary"><span>Introduction <small lang="ar">المقدمة</small></span></summary>{introduction()}</details>
        </Show>
      </Show>
      <Show when={!p.continued && !p.contextOnly && h().explanations?.length}>
        <section class="chapter-explanation" aria-label="Heading explanations">
          <header class="passage-heading passage-section-heading">
            <h3>Explanations</h3><h3 lang="ar" dir="rtl">الشروح</h3>
          </header>
          <For each={h().explanations}>{entry =>
            <Explanation heading preferred={p.language} entry={entry} href={"/sharh/" + entry.alias + "/heading/" + entry.id} />
          }</For>
        </section>
      </Show>
    </div>
  );
}


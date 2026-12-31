import { ActionMenu } from "../admin/action-menu";
import { RecordAction } from "../admin/record-action";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { chapterNumber } from "./book-heading-number";
export { chapterNumber } from "./book-heading-number";
import { createSignal, createUniqueId, For, Show, Suspense } from "solid-js";
import type { Row } from "../../shared/data";
import { ExplanationActions } from "../hadith/explanation-actions";
import { ShuruhButton } from "../hadith/shuruh";
import type { ColumnLanguage } from "../hadith/language-columns";
import { ReadingActions } from "./reading-actions";
import { PassageText } from "./passage-text";

export const headingDigits = (s: string) =>
  s.replace(/\d/g, (c) => String.fromCharCode(1632 + Number(c)));
export const headingLabel = (r: Row) =>
  r.title_en ||
  { 1: "Chapter", 2: "Section", 3: "Subsection" }[Number(r.level)] ||
  "Section";

type BreadcrumbTrail =
  | { headings: Row[]; headingHref: (heading: Row) => string; location?: never }
  | { location: { href: string; en: string; ar: string }; headings?: never; headingHref?: never };

export function BookBreadcrumbs(p: { book: Row; href: string; canonical?: boolean } & BreadcrumbTrail) {
  return <nav class="passage-context chapter-breadcrumbs" aria-label="Reading location">
    <For each={["en", "ar"] as const}>{lang => <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <a href={p.href} title={lang === "ar" ? p.book.breadcrumbTitle : p.book.name_en}>{lang === "ar" ? p.book.shortName : p.book.shortName_en}{p.canonical && (lang === "ar" ? " · الفهرس الموحّد" : " · Canonical")}</a>
      <Show when={p.location}>{location => <> &gt; <a href={location().href}>{location()[lang]}</a></>}</Show>
      <For each={p.headings}>{h => {
        const part = () => chapterNumber(h).at(-1)!;
        return <> &gt; <a href={p.headingHref?.(h)} title={lang === "ar" ? h.title : h.title_en}>{lang === "ar"
          ? (h.level === 1 ? "كتاب " : "باب ") + headingDigits(part())
          : (h.level === 1 ? "Chapter " : h.level === 3 ? "Subsection " : "Section ") + part()}</a></>;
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
  adminActions?: import("solid-js").JSX.Element;
  language?: ColumnLanguage;
  languageControls?: () => import("solid-js").JSX.Element;
  children?: import("solid-js").JSX.Element;
}) {
  const h = () => p.heading;
  const numbers = () => chapterNumber(h());
  const url = () => p.headingHref || (h().locationKey && h().href) || "/" + p.book.alias + "/" + numbers().join("/");
  const chapter = () => Number(h().level) === 1;
  const number = () => numbers().join(".");
  const arabicNumber = () => headingDigits(numbers().join("۔"));
  const english = () =>
    h().title_en || (h().title ? "" : headingLabel(h()));
  const hasIntro = () =>
    !p.continued && !p.contextOnly && (h().intro_en || h().intro);
  const actions = () => (
    <ReadingActions item={h()} book={p.book} headingUrl={url()} bookmarkLocation={p.bookmarkLocation || (h().locationKey ? {key:h().locationKey, title:h().title_en, type:"canonical-heading"} : undefined)} headingOnly />
  );
  const [collapsed, setCollapsed] = createSignal(false);
  const panelId = createUniqueId();
  const introLevel = () => chapter() ? "chapter" : Number(h().level) === 3 ? "subsection" : "section";
  const bookIntro = () => p.languageControls && hasIntro();
  const shuruh = () => (
    <Show when={!p.commentary && !p.continued && !p.contextOnly}>
      <ShuruhButton compact={!!p.languageControls} entries={h().explanations} heading reference={p.book.shortName_en + " · Heading " + number()} />
    </Show>
  );
  const inlineActions = () => <>
    <Show when={!hasIntro() || p.commentary}>{actions()}</Show>
    <Show when={!bookIntro()}>{shuruh()}</Show>
  </>;
  const introduction = () => <>
        <Show when={bookIntro()}>
          {p.languageControls?.()}
          <div class="chapter-intro-toolbar">
            <button type="button" aria-expanded={!collapsed()} aria-controls={panelId} onClick={() => setCollapsed(value => !value)}>
              <i aria-hidden="true" class={collapsed() ? "bi bi-chevron-right" : "bi bi-chevron-down"} />
              {collapsed() ? "Show" : "Hide"} {introLevel()} intro
            </button>
            {shuruh()}
          </div>
        </Show>
        <div class="chapter-introduction-panel" id={panelId} hidden={collapsed()}>
          <div class="passage-columns chapter-introduction" id={(p.commentary ? p.commentary + "-" : "") + "note-intro-" + h().id}>
            <Show when={h().intro_en}>
              <section lang="en">
                <InlineText block kind="heading" id={h().id} field="intro_en"><PassageText lang="en" preserveLines prefix={(p.commentary || "") + "toc-intro-" + h().id + "-en"} rendered={h().rendered?.intro_en} body={h().intro_en} /></InlineText>
              </section>
            </Show>
            <Show when={h().intro}>
              <section lang="ar" dir="rtl">
                <InlineText block kind="heading" id={h().id} field="intro"><PassageText lang="ar" preserveLines prefix={(p.commentary || "") + "toc-intro-" + h().id + "-ar"} rendered={h().rendered?.intro} body={h().intro} /></InlineText>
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
      <ActionMenu label="Heading actions" edge>
      <ContentEditor kind="heading" id={h().id}/>
      <RecordAction kind="heading" id={h().id} op="toc.revise" icon="arrow-repeat" label="Revise introduction"/>
      <Show when={p.book.type === "hadith" || p.book.type === "sirah"}>
        <ContentEditor kind="heading" id={h().id} action="hdith_toc_sharh.add" icon="plus" actionLabel="Add heading explanation"/>
        <Show when={Number(h().level) >= 2}>
          <ContentEditor kind="heading" id={h().id} action="toc.start" icon="signpost-split" actionLabel="Starting reference"/>
          <ContentEditor kind="heading" id={h().id} action="toc.start0" icon="list-nested" actionLabel="Starting sort number"/>
        </Show>
      </Show>
        <Show when={h().explanations?.length > 1}><ContentEditor kind="heading" id={h().id} action="hdith_toc_sharh.reorder" icon="list-ol" actionLabel="Reorder heading explanations"/></Show>
        {p.adminActions}
      </ActionMenu>
      <Show when={!p.hideTitle}>
        <div class="passage-heading passage-section-heading">
          <Show when={english()}>
            <div class="chapter-heading-title" lang="en">
              <Show when={!chapter()}>{inlineActions()}</Show>
              <Show
                when={chapter()}
                fallback={
                  <h3>
                    <InlineText kind="heading" id={h().id} field="title_en"><Show when={p.commentary} fallback={<>{number()} {english()}</>}><a href={url()}>{number()} {english()}</a></Show>{" "}</InlineText>
                    <Show when={p.continued}>
                      <small>(contd …)</small>
                    </Show>
                  </h3>
                }
              >
                <h2>
                  <InlineText kind="heading" id={h().id} field="title_en"><a href={url()}>
                    {number()}. {english()}
                  </a></InlineText>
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
                  <InlineText kind="heading" id={h().id} field="title"><Show when={p.commentary} fallback={<>{arabicNumber()} <span>{h().title}</span></>}><a href={url()}>{arabicNumber()} <span>{h().title}</span></a></Show></InlineText>
                </h3>
              }
            >
              <h2>
                <InlineText kind="heading" id={h().id} field="title"><a href={url()}>
                  {arabicNumber()}۔ {h().title}
                </a></InlineText>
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
    </div>
  );
}


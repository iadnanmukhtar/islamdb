import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { verseField, ArabicVerse } from "./quran-verse-words";

export function AyahHero(p: {
  verse: Row;
  words?: Row[];
  closeHref?: string;
  previousHref?: string | false | null;
  nextHref?: string | false | null;
  studyHref?: string;
  children: JSX.Element;
}) {
  const text = () => <ArabicVerse verse={p.verse} words={p.words} marker />;
  return <article class="reader-passage quran-study-hero">
    <nav class="quran-study-hero-navigation" aria-label="Ayah navigation">
      <Show when={p.closeHref}>{href => <a href={href()} aria-label="Close ayah study"><Icon name="x-lg" /></a>}</Show>
      <Show when={p.previousHref}>{href => <a href={href()} aria-label="Previous ayah"><Icon name="chevron-left" /></a>}</Show>
      <Show when={p.nextHref}>{href => <a href={href()} aria-label="Next ayah"><Icon name="chevron-right" /></a>}</Show>
    </nav>
    <div class="arabic" lang="ar" dir="rtl">
      <InlineText block kind="ayah" id={p.verse.id} field={verseField(p.verse)}><Show when={p.studyHref} fallback={text()}>{href =>
        <a class="quran-translations-ayah-link" href={href()} title={"View Quran " + p.verse.num}>{text()}</a>
      }</Show></InlineText>
    </div>
    <ContentEditor kind="ayah" id={p.verse.id} label={"ayah " + p.verse.num}/>
    {p.children}
  </article>;
}

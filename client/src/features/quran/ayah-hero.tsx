import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { For, Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { useReadingState } from "./reading-state";
import { ArabicVerse, verseField } from "./quran-verse-words";

import { ayahNumber } from "./quran-study-data";

export function AyahHero(p: {
  verses: Row[];
  renderVerse?: (verse: Row) => JSX.Element;
  words: Record<number, Row[]>;
  onClose?: () => void;
  closeHref?: string;
  previousHref?: string | false | null;
  nextHref?: string | false | null;
  studyHref?: string;
  children: JSX.Element;
}) {
  const { field } = useReadingState();
  const text = (verse: Row) => p.renderVerse ? p.renderVerse(verse) :
    <InlineText block kind="ayah" id={verse.id} field={verseField(verse, field())}>
      <ArabicVerse field={field()} verse={verse} words={p.words[ayahNumber(verse.num)]} marker />
    </InlineText>;
  return <article class="reader-passage quran-study-hero">
    <nav class="quran-study-hero-navigation" aria-label="Ayah navigation">
      <Show when={p.onClose}><button type="button" aria-label="Close ayah study" onClick={p.onClose}><Icon name="x-lg" /></button></Show>
      <Show when={p.closeHref}>{href => <a href={href()} aria-label="Close ayah study"><Icon name="x-lg" /></a>}</Show>
      <Show when={p.previousHref}>{href => <a href={href()} aria-label="Previous ayah"><Icon name="chevron-left" /></a>}</Show>
      <Show when={p.nextHref}>{href => <a href={href()} aria-label="Next ayah"><Icon name="chevron-right" /></a>}</Show>
    </nav>
    <div class="arabic" lang="ar" dir="rtl">
      <For each={p.verses}>{(verse, index) => <>
        {index() > 0 && " "}
        <Show when={p.studyHref} fallback={text(verse)}>{href =>
          <a class="quran-translations-ayah-link" href={href()} title={"View Quran " + verse.num}>{text(verse)}</a>
        }</Show>
      </>}</For>
    </div>
    <For each={p.verses}>{verse => <ContentEditor kind="ayah" id={verse.id} label={"ayah " + verse.num}/>}</For>
    {p.children}
  </article>;
}

import { createSignal, type Signal, For, Show, type JSX } from "solid-js";
import type { Row } from "../../shared/data";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { ReadingActions } from "../reader/reading-actions";
import { passageFragments } from "../reader/passage-text";
import { AyahHero } from "./ayah-hero";
import { AyahTabs } from "./ayah-tabs";
import { AyahDialog } from "./ayah-study";
import { useQuranAudio } from "./quran-study-audio";
import { ayahNumber, verseRange, type StudyPage } from "./quran-study-data";
import "./quran-study.css";

export function translationFields(d: StudyPage) {
  const display = (r: Row) => r.text_en || r.text_ur || r.text;
  const language = (r: Row) => (r.text_en ? "en" : r.text_ur ? "ur" : "ar");
  const translationLabel = (from: number, to: number, firstEntry: boolean) =>
    (firstEntry ? d.address.surah + ":" : "") + from + (to > from ? "–" + to : "");
  return { display, language, translationLabel };
}

export function StudyHero(p: { page: StudyPage; openQiraat?: Signal<boolean>; renderVerse?: (verse: Row, select?: (word: Row) => void) => JSX.Element; alias: string; closeHref?: string; onClose?: () => void }) {
  const [focus, setFocus] = createSignal<{ref:string}>();
  const d = p.page;
  const audio = useQuranAudio();
  const { display, language, translationLabel } = translationFields(d);
  const focusRows = d.source.filter(
    (v) =>
      d.address.start != null &&
      ayahNumber(v.num) >= d.address.start &&
      ayahNumber(v.num) <= d.address.end!,
  );
  const first = focusRows[0];
  const last = focusRows.at(-1);
  const selection = first && last && audio.selection(first.num, last.num);
  const range = focusRows.length > 1 ? verseRange(first.num, last!.num) : undefined;
  const heroTranslations = first && last ? d.translations.filter(t =>
    t.ayahFrom <= ayahNumber(last.num) && t.ayahTo >= ayahNumber(first.num)
  ) : [];
  return (
    <Show when={first}>
      <AyahHero renderVerse={p.renderVerse ? verse => p.renderVerse!(verse, range ? undefined :
        word => setFocus({ref: verse.num + ":" + word.word})) : undefined} verses={focusRows} words={d.words} closeHref={p.closeHref} onClose={p.onClose}
        previousHref={!range && d.previous} nextHref={!range && d.next}>
        <Show when={heroTranslations.length}>
          <div class="quran-study-hero-translation" dir={language(heroTranslations[0]) === "en" ? "ltr" : "rtl"}>
            <For each={heroTranslations}>{(t, index) => (
              <span class="quran-study-translation-verse" lang={language(t)} dir={language(t) === "en" ? "ltr" : "rtl"}>
                <sup>{translationLabel(Math.max(t.ayahFrom, ayahNumber(first.num)),
                  Math.min(t.ayahTo, ayahNumber(last!.num)), index() === 0)}</sup>{" "}
                <InlineText kind="commentary" id={t.id} field={language(t) === "ar" ? "text" : "text_" + language(t)}>
                  <span class="quran-study-verse-text" innerHTML={passageFragments(
                    (display(t) || "").replace(/\[\^[^\]]+\]/g, ""), "", "hero-" + t.id,
                  ).body}/>
                </InlineText>
                <ContentEditor kind="commentary" id={t.id} label="translation"/>
              </span>
            )}</For>
            <span class="quran-study-attribution"> — {d.book.shortName_en}</span>
          </div>
        </Show>
        <ReadingActions book={{ alias: "quran", type: "quran" }} quranTranslation={p.alias}
          item={first} ayahHero={{
            range,
            play: selection?.play,
            study: () => <AyahDialog refNum={first.num} studyPage={d}
              references={(range ? focusRows : d.source).map(row => row.num)} separateTriggers hero/>,
          }}/>
        <AyahTabs verses={focusRows} focus={focus()} openQiraat={p.openQiraat} stop={range ? undefined : selection?.stop}
          work={p.alias} versePrefix={d.prefix}/>
      </AyahHero>
    </Show>
  );
}

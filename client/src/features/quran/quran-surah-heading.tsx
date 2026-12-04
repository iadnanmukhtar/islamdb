import { QuranNavigationTrigger } from "./quran-navigation-trigger";
import "./quran-surah-heading.css";
import { createResource, Show } from "solid-js";
import { portableBasmalah } from "./quran-selection-copy";
import { shareVerseText } from "./share-rows";
import { load, type Row } from "../../shared/data";
import { ReadingActions } from "../reader/reading-actions";
export const digits = (n: number) =>
  String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
function opensSurah(reference?: string) {
  const [surah, ayah] = (reference || "").split(":").map(Number);
  return ayah === 1 && surah > 1 && surah !== 9;
}

export function BasmalahTranslation(p: { reference?: string; alias: string }) {
  const [entry] = createResource(() => opensSurah(p.reference) && p.alias, async alias => {
    const page = await load("/pages/quran/" + encodeURIComponent(alias) + "/quran:1:1").catch(() => undefined);
    return page?.items?.find((row: Row) => row.ayahFrom === 1 && row.ayahTo === 1);
  });
  return <Show when={opensSurah(p.reference) && entry()?.alias === p.alias && entry()}>{row => {
    const lang = () => row().text_en ? "en" : row().text_ur ? "ur" : "ar";
    return <div class="quran-basmalah-translation" lang={lang()} dir={lang() === "en" ? "ltr" : "rtl"}>
      {shareVerseText(row().text_en || row().text_ur || row().text || "")}
    </div>;
  }}</Show>;
}

export function TafsirBasmalah(p: { reference?: string; alias: string }) {
  return <Show when={opensSurah(p.reference)}><div class="ui-reading-columns" dir="ltr">
    <BasmalahTranslation reference={p.reference} alias={p.alias} />
    <div class="tafsir-source-ayahs" lang="ar" dir="rtl"><QuranBasmalah reference={p.reference} /></div>
  </div></Show>;
}

export function QuranBasmalah(p: { reference?: string }) {
  return <Show when={opensSurah(p.reference)}><div class="quran-basmalah" data-quran-copy={portableBasmalah} lang="ar" dir="rtl">﷽</div></Show>;
}

export function QuranSurahHeading(p: { chapter: Row; surah: number }) {
  function surahTrigger(arabic = false) {
    return (
      <QuranNavigationTrigger
        class="quran-mushaf-navigation-label quran-surah-navigation-title"
        tab="surah"
        surah={p.surah}
        label={
          arabic ? "اختيار سورة" : "Choose surah: " + p.chapter.title_en
        }
      >
        {arabic ? (
          <>
            {digits(p.surah)}۔{" "}
            <span
              class="quran-surah-name"
              dir="ltr"
              role="img"
              aria-label={p.chapter.title}
            >
              {"surah" + String(p.surah).padStart(3, "0")}
            </span>
          </>
        ) : (
          p.surah + ". " + p.chapter.title_en
        )}
      </QuranNavigationTrigger>
    );
  }
  return (
    <header class="quran-surah-heading passage-heading passage-section-heading">
      <div class="chapter-heading-title" lang="en">
        <h2>
          {surahTrigger()}
          <Show when={p.chapter.revelation}>
            <span
              class={
                "quran-revelation-icon quran-revelation-icon-" +
                p.chapter.revelation
              }
              role="img"
              aria-label={
                p.chapter.revelation === "madani" ? "Madani" : "Makki"
              }
            />
          </Show>
        </h2>
        <ReadingActions
          book={{ alias: "quran" }}
          item={p.chapter}
          headingOnly
          headingUrl={"/quran/" + p.surah}
        />
      </div>
      <div class="chapter-heading-title" lang="ar" dir="rtl">
        <h2>{surahTrigger(true)}</h2>
      </div>
    </header>
  );
}

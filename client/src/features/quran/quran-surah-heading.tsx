import "./quran-surah-heading.css";
import { Show } from "solid-js";
import type { Row } from "../../shared/data";
import { ReadingActions } from "../reader/reading-actions";
export const digits = (n: number) =>
  String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);
export function QuranSurahHeading(p: { chapter: Row; surah: number }) {
  function surahTrigger(arabic = false) {
    return (
      <button
        class="quran-mushaf-navigation-label quran-surah-navigation-title"
        type="button"
        data-bs-toggle="offcanvas"
        data-bs-target="#quran-navigation-rail"
        data-navigation-open-tab="surah"
        data-navigation-surah={p.surah}
        aria-controls="quran-navigation-rail"
        aria-label={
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
      </button>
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

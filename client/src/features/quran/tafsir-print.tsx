import { verseScriptBody, verseScriptEnding } from "../../../../shared/verse-script";
import { isLocalReverseTafsir, isReverseSurahOrder } from "../../../../shared/tafsir-order";
import { For } from "solid-js";
import { load, type Row } from "../../shared/data";
import { PassageText } from "../reader/passage-text";
import { loadBookNavigation } from "./quran-navigation-data";
import { shareRows } from "./share-rows";

export async function tafsirPrintChoices(
  book: Row,
  entry: Row,
  chapters: boolean,
) {
  if (chapters) {
    const reverse = isReverseSurahOrder(book);
    const scoped = isLocalReverseTafsir(book);
    const { surahs } = await loadBookNavigation(scoped ? book.slug : undefined);
    const headings = surahs.map((s) => ({
      id: s.num,
      level: 1,
      h1: s.num,
      title: s.arabic,
      title_en: s.name,
      start: s.num + ":" + (s.coveredAyahs?.[0] ?? 1),
      end: s.num + ":" + (s.coveredAyahs?.at(-1) ?? s.ayahs),
    }));
    return reverse && !scoped ? headings.reverse() : headings;
  }
  const data = await load("/pages/quran/" + entry.surah + "?limit=100");
  return data.headings.items as Row[];
}

export function tafsirPrintSection(heading: Row, entry: Row) {
  return (
    Number(heading.h1) === Number(entry.surah) &&
    (heading.level === 1 ||
      (Number(heading.start.split(":")[1]) <= entry.ayahFrom &&
        Number(heading.end.split(":")[1]) >= entry.ayahFrom))
  );
}

export async function tafsirPrintPage(
  book: Row,
  heading: Row,
  seen: Set<number>,
  current?: Row[],
) {
  const surah = Number(heading.h1);
  const start = Number(String(heading.start).split(":")[1]);
  const end = Number(String(heading.end).split(":")[1]);
  const path =
    "/reader/quran/tafsir/" +
    encodeURIComponent(book.alias) +
    "/print/" +
    surah +
    "/" +
    start +
    "/" +
    end;
  const entries = current || (await shareRows(path)).items;
  const items = entries.filter((entry) => !seen.has(entry.id));
  if (!items.length) return;
  items.forEach((entry) => seen.add(entry.id));
  const first = Math.min(...items.map((entry) => entry.ayahFrom)),
    last = Math.max(...items.map((entry) => entry.ayahTo));
  const ayahs = (
    await shareRows(
      "/pages/quran:" +
        surah +
        ":" +
        first +
        (first === last ? "" : "-" + last),
    )
  ).items;
  return { heading, items, ayahs };
}

export function TafsirPrintEntry(p: { entry: Row; ayahs: Row[] }) {
  const r = p.entry;
  return (
    <article class="tafsir-commentary">
      <For
        each={p.ayahs.filter(
          (v) =>
            Number(v.numInChapter) >= r.ayahFrom &&
            Number(v.numInChapter) <= r.ayahTo,
        )}
      >
        {(v) => (
          <h3 lang="ar" dir="rtl">
            <bdi dir="ltr">{v.num}</bdi> {verseScriptBody(v.body)}{" "}
            <span class="tafsir-ayah-ending" dir="rtl">{verseScriptEnding(Number(v.numInChapter))}</span>
          </h3>
        )}
      </For>
      <For each={["ar", "en"]}>
        {(lang) => {
          const suffix = lang === "ar" ? "" : "_" + lang;
          return (
            <PassageText videoPreviews
              lang={lang}
              prefix={"print-tafsir-" + r.id + "-" + lang}
              body={r["text" + suffix]}
              notes={r["footnotes" + suffix]}
            />
          );
        }}
      </For>
    </article>
  );
}

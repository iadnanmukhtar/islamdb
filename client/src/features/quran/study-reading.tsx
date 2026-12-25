import "./mushaf-reader.css";
import { createMemo, For, Show } from "solid-js";
import { InlineText } from "../admin/inline-text";
import { readerResource } from "../admin/reader-refresh";
import { json, type Row } from "../../shared/data";
import { createMushafText, wordRef, type MushafSheet } from "./mushaf-text";
import { ArabicVerse, VerseTokens, verseField } from "./quran-verse-words";
import { useReadingState } from "./reading-state";

type SheetText = ReturnType<typeof createMushafText>;

export function ayahWords(t: SheetText, reference: string) {
  return studyWords(t, t.displayWords().filter(w => wordRef(w) === reference));
}

function studyWords(t: SheetText, words: Row[]) {
  return words.filter(w => Number(w.is_ayah_marker) || t.included(w)).map(w => ({
    w, rule: Number(w.is_ayah_marker) ? undefined : t.ruleFor(w),
  }));
}
type StudyWords = ReturnType<typeof ayahWords>;

export function MushafVerse(p: { verse: Row; text: SheetText; field: string; words: StudyWords; select?: (w: Row) => void }) {
  const t = p.text;
  const tokens = () => p.words.map(({w, rule}, index) => {
    if (Number(w.is_ayah_marker))
      return { text: <span class="quran-study-ending">{" "}{t.ending(w)}</span> };
    return {
      rule, selectRule: rule && p.select ? () => p.select!(w) : undefined,
      word: { ...w, meaning_en: w.source_meaning_en || w.meaning_en },
      text: <>{index ? " " : ""}<span data-quran-copy={t.copyText(w)}
        data-riwayah-layer={t.variant(w)?.layer}>
        {t.printedWord(w, t.token(w))}
      </span></>,
    };
  });
  const loading = () => p.field === "body" ? t.imported.loading : t.alternate.loading;
  const content = () => <span data-script={p.field}>
    <Show when={t.readingReady() && (p.field !== "body_warsh" || t.warshText())}
      fallback={<span role="alert" lang="en" dir="ltr">{loading() ? "Loading ayah…" : "Qiraat unavailable"}</span>}>
      <VerseTokens reference={p.verse.num} tokens={tokens()} />
    </Show>
  </span>;
  // Imported variants have no editable ayah column. Never offer to save them over Hafs.
  return t.state.reading()[1] === "hafs" || p.field === "body_warsh"
    ? <InlineText block kind="ayah" id={p.verse.id} field={p.field}>{content()}</InlineText>
    : content();
}

// Validate variants against complete sheets, including both halves of split ayat.
async function studySheets(rows: Row[]): Promise<MushafSheet[]> {
  const refs = [rows[0].num, rows.at(-1)!.num];
  const pageFor = async (ref: string): Promise<number> =>
    (await json("/reader/quran/page-for-ref/" + ref.replace(":", "/"))).page;
  const start = pageFor(refs[0]);
  const [first, last] = await Promise.all([start, refs[0] === refs[1] ? start : pageFor(refs[1])]);
  if (!first || !last) return [];
  const sheets: MushafSheet[] = [];
  for (let page = first; page <= last; page += 5) {
    const pages = Array.from({length: Math.min(5, last - page + 1)}, (_, i) => page + i);
    sheets.push(...await json("/reader/quran/page-batch/" + pages.join(",")));
  }
  if (last < 604 && !sheets.at(-1)?.words.some(w => wordRef(w) === refs[1] && Number(w.is_ayah_marker)))
    sheets.push(...await json("/reader/quran/page-batch/" + (last + 1)));
  return sheets;
}

export function createStudyReading(rows: Row[]) {
  const state = useReadingState();
  const variant = () => state.reading()[1] !== "hafs";
  const [sheets] = readerResource(() => variant() && rows.length ? rows : false,
    rows => studySheets(rows).catch(() => []));
  const texts = createMemo(() => sheets()?.map(sheet => createMushafText(sheet, state)) ?? []);
  const byRef = createMemo(() => {
    const index = new Map<string, {text: SheetText; words: StudyWords}[]>();
    for (const text of texts()) {
      const groups = new Map<string, Row[]>();
      for (const word of text.displayWords()) {
        const ref = wordRef(word);
        if (!groups.has(ref)) groups.set(ref, []);
        groups.get(ref)!.push(word);
      }
      for (const [ref, group] of groups) {
        const parts = index.get(ref) ?? [];
        parts.push({text, words: studyWords(text, group)});
        index.set(ref, parts);
      }
    }
    return index;
  });
  function render(verse: Row, passage = false, select?: (word: Row) => void) {
    // The Study introduction (istiʿādhah) has no Mushaf word positions.
    if (verse.num === "1:0") return <ArabicVerse verse={verse} field={state.field()} />;
    const segments = () => byRef().get(verse.num) ?? [];
    return <Show when={segments().length} fallback={<span lang="en" dir="ltr">{sheets.loading ? "Loading ayah…" : "Qiraat unavailable"}</span>}>
      <For each={segments()}>{({text, words}, index) => <>
        {index() > 0 && " "}
        <MushafVerse verse={verse} select={select} text={text} field={state.field()}
          words={passage && Number(words.at(-1)?.w.is_ayah_marker) ? words.slice(0,-1) : words} />
      </>}</For>
    </Show>;
  }
  function ending(verse: Row) {
    const last = byRef().get(verse.num)?.at(-1);
    const word = last?.words.at(-1)?.w;
    return last && Number(word?.is_ayah_marker) ? last.text.ending(word!) : "";
  }
  return { variant, render, ending, field: (verse: Row) => verseField(verse, state.field()) };
}

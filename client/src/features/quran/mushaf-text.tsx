import { useReadingCatalog } from "./reading-catalog";
import { pageEdition } from "../../../../shared/riwayat";
import { readingRule, reviewedChanges, importedChanges, uthmaniToken, type ImportedPage } from "../../../../shared/riwayah-words";
import { numberedWords } from "../../../../shared/riwayah-numbering";
import { verseScriptEnding } from "../../../../shared/verse-script";
import { createMemo } from "solid-js";
import { readerResource } from "../admin/reader-refresh";
import { json, type Row } from "../../shared/data";
import { warshPage } from "../../../../shared/warsh-mushaf";
import type { useReadingState } from "./reading-state";

export type MushafSheet = { page: number; words: Row[] };
export const wordRef = (w: Row) => w.surah + ":" + w.ayah;

export function createMushafText(p: MushafSheet, state: Pick<ReturnType<typeof useReadingState>, "reading" | "narratorName" | "edition" | "field">) {
  const { reading, edition } = state;
  const [alternate, { refetch: reloadScript }] = readerResource(
    () => {
      const refs = [...new Set(p.words.map(wordRef))];
      return refs.length && ["indo-pak", "warsh"].includes(edition())
        ? "/reader/quran/script/" +
            edition() +
            "?refs=" +
            encodeURIComponent(refs.join(","))
        : false;
    },
    async path => {
      const warsh = path.startsWith("/reader/quran/script/warsh?");
      try {
        const data = await json(path);
        if (!warsh) return { indoPak: data.wordsByAyah };
        const groups = new Map<string, number[]>();
        for (const word of p.words) {
          if (Number(word.is_ayah_marker)) continue;
          const key = wordRef(word);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push(Number(word.global_word_id));
        }
        const text = warshPage(groups, data.ayahsByRef);
        return { warsh: text };
      } catch (error) {
        if (warsh) return undefined;
        throw error;
      }
    },
  );
  const useVariants = () => reading()[1] !== "hafs";
  const passageTone = (w: Row) => (!useVariants() || edition() === "warsh") && w.passageTone === 1;
  const hasEdition = () => pageEdition(reading()[1], Number(p.page));
  const [imported, {refetch: retryImport}] = readerResource(
    () => useVariants() && hasEdition()
      ? "/reader/quran/riwayah/" + reading()[1] + "/" + p.page : false,
    async (path): Promise<ImportedPage | undefined> => {
      try { return await json(path); } catch { return undefined; }
    },
  );
  const readingChanges = createMemo(() => {
    if (!useVariants()) return {};
    const page = Number(p.page);
    const id = reading()[1];
    const words = new Map<string,string>(p.words.filter(w => !Number(w.is_ayah_marker))
      .map(w => [wordRef(w) + ":" + w.word, w.source_text || w.text]));
    if (page <= 2) return reviewedChanges(id, page, words);
    return imported.loading || !hasEdition() ? undefined : importedChanges(id, page, words, imported());
  });
  // The native Warsh script supplies the text independently. A missing
  // comparison page must never hide it or substitute Uthmani text.
  const readingReady = () => edition() === "warsh" || !!readingChanges();
  const catalog = useReadingCatalog();
  const displayWords = createMemo(() => numberedWords(p.words, reading()[1], catalog()?.boundaries));
  const warshText = () => alternate.loading ? undefined : alternate()?.warsh;
  const variant = (w: Row) => {
    const change = readingChanges()?.[wordRef(w) + ":" + w.word];
    if (edition() === "warsh" && (!change?.text || !warshText()?.[w.global_word_id])) return;
    return change;
  };
  const included = (w: Row) => edition() === "warsh"
    ? warshText()?.[w.global_word_id] !== "" : variant(w)?.text !== "";
  const baseToken = (w: Row, text: string) =>
    edition() === "uthmani" ? uthmaniToken(wordRef(w) + ":" + w.word, text) : text;
  const ruleFor = (w: Row) => readingRule(state.narratorName(), baseToken(w, w.source_text || w.text), variant(w));
  const token = (w: Row) => edition() === "warsh"
    ? warshText()?.[w.global_word_id] ?? ""
    : variant(w)?.text || (edition() === "indo-pak" && alternate()?.indoPak?.[wordRef(w)]?.find((x: Row) => Number(x.word) === Number(w.word))?.text)
      || baseToken(w, w.source_text || w.text);
  // Keep the pronounced spelling for copying and accessibility. The printed
  // rasm at 81:24 carries a small vocalized ẓāʾ above the ḍād.
  const printedWord = (w: Row, text: string) =>
    Number(w.surah) === 81 && Number(w.ayah) === 24 && Number(w.word) === 5 && text.includes("ظَ")
      ? <span class="riwayah-small-zha" role="img" aria-label={text}>{text.replace("ظَ", "ض")}</span>
      : text;
  const copyText = (w: Row) => reading()[1] !== "hafs" ? token(w) : baseToken(w, w.text_alt || w.source_text || w.text);
  const ending = (w: Row) => verseScriptEnding(Number(w.displayAyah ?? w.ayah), edition() === "warsh" ? "body_warsh" : "body");
  return {
    state, alternate, reloadScript, passageTone, hasEdition, imported, retryImport, readingReady,
    displayWords, warshText, variant, included, ruleFor, token, printedWord, copyText, ending,
  };
}

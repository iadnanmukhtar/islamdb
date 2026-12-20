import assert from "node:assert/strict";
import { pool, rows } from "../server/db.js";
import { dictionary, dictionaryCatalog, dictionaryLinks, dictionarySamples } from "../server/features/quran/dictionary.js";
import { dictionaryKey, dictionaryPath, ilYasinRef } from "../shared/dictionary-key.js";
import { dictionaryVerseBody, verseHighlights, verseTokens } from "../shared/dictionary-verse.js";
import { verseScriptBody } from "../shared/verse-script.js";

// Derive expected references from the numbered corpus, independently of
// the reader's family index. A repeated word has one card but several marks.
async function checkCoverage() {
  const tokens = await rows(`SELECT w.id,w.surah,w.ayah,w.text,w.lemma,w.pos,d.dictionary_word,
      w.grammar_parts_of_speech LIKE '%VOC%' AS vocative
    FROM quran_corpus_words w LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=w.id
    WHERE w.ayah>0 ORDER BY w.surah,w.ayah,w.word`);
  const verses = await rows(`SELECT num,COALESCE(NULLIF(body_ar_alt,''),body) body,body_indopak,body_warsh
    FROM hadiths WHERE bookId=0 AND numInChapter>0`);
  assert.equal(verses.length, 6236);
  await dictionaryLinks(tokens);

  const groups = new Map<string, string>();
  const pages = new Map<string, Set<string>>();
  const spellings = new Map<string, Set<string>>();
  const positions = new Map<string, (string | null)[]>();
  const vocatives = new Map<string, Set<number>>();
  for (const t of tokens) {
    const ref = t.surah + ":" + t.ayah;
    const path = t.dictionary_url;
    assert(path && t.dictionary_word, `Missing dictionary link at ${ref} for ${t.text}`);
    const key = JSON.stringify([t.lemma?.normalize("NFC") || null, t.pos, t.lemma ? null : t.dictionary_word]);
    if (groups.has(key)) assert.equal(path, groups.get(key), `Split lemma at ${ref}: ${key}`);
    groups.set(key, path);
    if (!pages.has(path)) pages.set(path, new Set());
    pages.get(path)!.add(ref);
    if (!spellings.has(t.dictionary_word)) spellings.set(t.dictionary_word, new Set());
    spellings.get(t.dictionary_word)!.add(path);

    const words = positions.get(ref) ?? [];
    if (Number(t.vocative) && /^و?ي/u.test(dictionaryKey(t.text))) {
      if (!vocatives.has(ref)) vocatives.set(ref, new Set());
      vocatives.get(ref)!.add(words.length);
    }
    // The joined ما records link only their verb. إل ياسين is one target.
    const parts = ref === ilYasinRef ? [t.text] : t.text.trim().split(/\s+/);
    for (const part of parts)
      words.push(parts.length > 1 && dictionaryKey(part) === "ما" ? null : path);
    positions.set(ref, words);
  }
  assert.equal(pages.size, groups.size, "Distinct grammatical senses share a URL");
  assert.equal(positions.size, verses.length);
  for (const verse of verses) {
    const ref = verse.num;
    const words = positions.get(ref);
    assert(words, `No corpus words for ${ref}`);
    for (const field of ["body", "body_indopak", "body_warsh"]) {
      if (!verse[field]) continue;
      const text = field === "body" ? dictionaryVerseBody(ref, verse.body) : verse[field];
      const visible = verseTokens(ref, verseScriptBody(text, field)).filter((s) => /\p{Letter}/u.test(s));
      assert.equal(verseHighlights(ref, field, words.map(Boolean)).length, visible.length, `${ref} ${field}`);
    }
  }

  const prefix = dictionaryPath("يا");
  pages.set(prefix, new Set(vocatives.keys()));
  let prefixHits = 0;
  let cards = 0;
  let highlights = 0;
  const firstPages = new Map<string, string[]>();
  for (const [path, refs] of pages) {
    const [, , , word, sense] = decodeURIComponent(path).split("/");
    const seen: string[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const batch = await dictionarySamples(word, offset, sense);
      if (offset === 0) firstPages.set(path, batch.page);
      assert(batch.nextOffset === null || batch.nextOffset > offset, path);
      offset = batch.nextOffset;
      for (const ref of batch.page) {
        const marks = batch.positions.get(ref);
        assert(marks);
        const expected = positions.get(ref)?.map((p, i) =>
          path === prefix ? vocatives.get(ref)!.has(i) : p === path,
        );
        assert.deepEqual(marks, expected, `${word} ${ref}`);
        if (path === prefix) prefixHits += marks.filter(Boolean).length;
        else highlights += marks.filter(Boolean).length;
        seen.push(ref);
      }
    }
    assert.deepEqual(seen, [...refs], decodeURIComponent(path));
    cards += seen.length;
  }
  assert.equal(highlights, tokens.length);
  assert.equal(prefixHits, 361);
  // A bare lookup is only deterministic when the spelling has one sense.
  for (const [word, paths] of spellings) {
    if (paths.size !== 1) continue;
    const [path] = paths;
    const first = await dictionarySamples(word, 0);
    assert.deepEqual(first.page, firstPages.get(path), word);
  }
  // Imported spellings and components may have no standalone corpus row.
  // Require every one to resolve to real, highlighted āyāt as well.
  const { catalog, choices } = await dictionaryCatalog();
  const urls = new Set<string>();
  for (const entry of catalog.values()) {
    for (const choice of choices(entry)) {
      urls.add(choice.path);
      if (spellings.has(entry.word)) {
        assert(spellings.get(entry.word)!.has(choice.path), entry.word);
        continue;
      }
      const [detail] = (await dictionary(entry.word, true)).items;
      assert(detail && "refs" in detail && detail.refs.length, entry.word);
      assert.equal(detail.path ?? dictionaryPath(detail.word), choice.path, entry.word);
      assert.deepEqual([...new Set(detail.refs)], [...pages.get(choice.path)!], entry.word);
      const first = await dictionarySamples(entry.word, 0);
      assert.deepEqual(first.page, firstPages.get(choice.path), entry.word);
      if (choice.path === prefix) {
        assert.equal(detail.occurrences?.length, prefixHits);
        const surahs = new Set([...vocatives.keys()].map(ref => ref.split(":")[0]));
        assert.deepEqual(detail.statistics?.slice(0, 2), [
          "مرات الورود " + prefixHits,
          "عدد السور " + surahs.size,
        ]);
      }
    }
  }
  assert.deepEqual(urls, new Set(pages.keys()));
  console.log({ pages: urls.size, spellings: catalog.size, verses: verses.length, cards, highlights, prefixHits });
}

try {
  await checkCoverage();
} finally {
  await pool.end();
}

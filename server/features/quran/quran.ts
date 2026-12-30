import { irab, irabForTab } from "./irab.js";
import { defaultTranslationAlias } from "../../../shared/quran-translation.js";
import { studyNotes } from "./studyNotes.js";
import { sourceEntry } from "./quranpedia.js";
import { pageNotes, wordNotes } from "./qiraat.js";
import { dictionaryVerseBody } from "../../../shared/dictionary-verse.js";
import { dictionaryLinks, gharibStudy } from "./dictionary.js";
import * as search from "../search/catalogSuggestions.js";
import * as cheerioModule from "cheerio";
import { editionPart } from "./scriptText.js";
import quranMushaf from "./services/QuranMushaf.js";
import quranHeadingOutlines from "./services/QuranHeadingOutlines.js";
import quranTocSubdivisions from "./services/QuranTocSubdivisions.js";
import { autocompleteSuggestions } from "../search/searchService.js";
import { numberArticles } from "../library/introductions.js";
import { authoredIntroduction } from "../search/sources.js";
import { book } from "../library/books.js";
import { quranHeadingOrder, quranHeadings, studyOutline } from "./studyOutline.js";
import { quranSubdivisions } from "./quranSubdivisions.js";
import { HttpError, integer, list, pageOf, required, rows, settings } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import type { Request } from "express";

const similarAyat = "s.similarity_source IN ('qul_similar_ayah','quranpedia_similar')";
const corpusFrom=" FROM quran_corpus_words w LEFT JOIN quran_dictionary_corpus d ON d.corpus_word_id=w.id ";
async function corpusLinks<T extends {items:Record<string,any>[]}>(page:T){
 await dictionaryLinks(page.items);
 return page;
}
const verseFields = `d.id,c.id commentaryId,d.num ref,d.num,COALESCE(NULLIF(d.body_ar_alt,''),d.body) body,
  d.body_indopak,d.body_warsh,d.body_en,c.text,c.text_en,c.text_ur`;
const relatedFields = `${verseFields},chapter.title_en surahEn,chapter.title surahAr,? translator`;
const chapterJoin = "JOIN toc chapter ON chapter.bookId=d.bookId AND chapter.level=1 AND chapter.h1=d.h1";
const translationJoin = `LEFT JOIN hadiths_commentary c ON c.id=(
  SELECT t.id FROM hadiths_commentary t WHERE t.bookId=? AND t.surah=d.h1
  AND t.ayahFrom<=d.numInChapter AND t.ayahTo>=d.numInChapter ORDER BY t.ayahFrom,t.passageNum,t.id LIMIT 1)`;

export async function dictionaryVerses(refs: string[], alias: string):Promise<Record<string,any>[]> {
  if (!refs.length) return [];
  const preferred = await book(alias, "trans").catch(error => {
    if (error instanceof HttpError && error.status === 404) return undefined;
    throw error;
  });
  const work = preferred?.lang === "en" ? preferred : await book(defaultTranslationAlias, "trans");
  const verses = await rows(`SELECT ${verseFields}
    FROM hadiths d ${translationJoin}
    WHERE d.bookId=0 AND d.num IN (${refs.map(() => "?").join(",")})
    ORDER BY d.h1,d.numInChapter`, [work.id, ...refs]);
  // A partial translation may have no entry covering a particular ayah.
  // Only attribute text we actually obtained from a translation book.
  for (const verse of verses) verse.text_en = verse.text_en?.trim();
  const missing = verses.filter(v => !v.text_en).map(v => v.ref);
  const fallback = work.alias !== defaultTranslationAlias && missing.length
    ? await dictionaryVerses(missing, defaultTranslationAlias) : [];
  return verses.map(v => fallback.find(row => row.ref === v.ref) ?? {
    ...v,
    body: dictionaryVerseBody(v.ref, v.body),
    text_en: v.text_en || v.body_en,
    translator: v.text_en ? work.shortName_en : undefined,
    translationAlias: v.text_en ? work.alias : undefined,
  });
}

export async function quranResource(req: Request) {
  const [resource, ...parts] = req.path.split("/").filter(Boolean);
  const page = pageOf(req.query);
  switch (resource) {
    case "mushaf-search": {
      await initialize();
      const source=search;
      const term=source.truncateQuery(String(req.query.q || "").trim());
      if(term.length<2) return {items:[]};
      const matches=await source.withQuranMushafPages(await autocompleteSuggestions(term, { b: "quran" }, true, req.query.part));
      return {items:matches.filter(r=>r.type === "Mushaf" || r.is_quran && r.mushaf_page && /^quran:\d+:\d+(?:-\d+)?$/.test(r.ref || ""))};
    }
    case "study-outline":
      if (parts.length !== 1) break;
      return studyOutline(integer(parts[0], 1, 114));
    case "reciters": return rows("SELECT slug,reciter_name FROM quran_recitations WHERE enabled=1 ORDER BY ordinal,id");
    case "tajwid": {
      if (parts.length !== 2) break;
      const ref = integer(parts[0], 1, 114) + ":" + integer(parts[1], 1, 286);
      const endpoint = new URL(settings.upstreams.tajwidUrl);
      endpoint.searchParams.set("verse_key", ref);
      const upstream = await fetch(endpoint, {signal:AbortSignal.timeout(6000)});
      if (!upstream.ok) throw new HttpError(503, "Tajwid edition unavailable", { cause: new Error("Upstream HTTP " + upstream.status) });
      const verse = (await upstream.json()).verses?.[0];
      if (verse?.verse_key !== ref || typeof verse.text_uthmani_tajweed !== "string")
        throw new HttpError(404, "Tajwid verse unavailable");
      const $ = cheerioModule.load(verse.text_uthmani_tajweed, null, false);
      const segments: {text:string,rule:string}[] = [];
      function read(nodes: {type:string,name?:string,data?:string,attribs?:Record<string,string>,children?:any[]}[], rule="") {
        for (const node of nodes) {
          if (node.type === "text") segments.push({text:node.data || "",rule});
          else if (node.children) read(node.children,node.name==="tajweed" ? node.attribs?.class || "" : rule);
        }
      }
      read($.root().contents().toArray());
      return {ref,segments};
    }
    case "text": {
      await initialize();
      const [script, part] = parts;
      if (
        parts.length !== 2 ||
        (script !== "uthmani" && script !== "indo-pak" && script !== "warsh")
      )
        break;
      return editionPart(
        script,
        integer(part, 0, 28),
      );
    }
    case "study-words": {
      if (parts.length !== 3) break;
      const surah = integer(parts[0], 1, 114);
      const first = integer(parts[1], 0, 286);
      const last = integer(parts[2], first, 286);
      return corpusLinks({items: await rows(
        "SELECT w.id,ayah,word,text,meaning_en,dictionary_word"+corpusFrom+"WHERE surah=? AND ayah BETWEEN ? AND ? ORDER BY ayah,word,id",
        [surah,first,last],
      )});
    }
    case "corpus-chapter":
    case "corpus": {
      const chapter = integer(parts[0], 1, 114);
      let first = 0,
        last = 286;
      if (resource === "corpus") {
        const section = integer(parts[1], 1, 1000);
        const h = required(
          (
            await rows(
              `SELECT t.start,t.end FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran'
          AND t.level=2 AND t.h1=? AND t.h2=? AND t.quran_subdivision IS NULL LIMIT 1`,
              [chapter, section],
            )
          )[0],
        );
        first = Number(h.start.split(":")[1]);
        last = Number(h.end.split(":")[1]);
      }
      return corpusLinks(await list(
        `SELECT id,surah,ayah,word,text,simple_text,meaning_en,lemma,root,stem,pos,dictionary_word${corpusFrom}
        WHERE surah=? AND ayah BETWEEN ? AND ? ORDER BY ayah,word,id`,
        [chapter, first, last],
        page,
      ));
    }
    case "page-for-ref": {
      if (parts.length !== 2) break;
      const surah = integer(parts[0], 1, 114);
      const ayah = integer(parts[1], surah === 1 ? 0 : 1, 286);
      await initialize();
      return { page: await quranMushaf.pageForRef(surah, Math.max(1, ayah)) };
    }
    case "page-outlines": {
      const chapter = integer(parts[0], 1, 114);
      await initialize();
      return quranHeadingOutlines.buildOutlines([chapter], await quranHeadings(chapter));
    }
    case "mushaf-qiraat": {
      if (parts.length !== 1) break;
      return pageNotes(integer(parts[0], 1, 604));
    }
    case "qiraat": {
      if (parts.length !== 3) break;
      const surah = integer(parts[0], 1, 114);
      const start = integer(parts[1], 1, 286);
      const end = integer(parts[2], start, 286);
      return { items: await wordNotes(surah, start, end) };
    }
    case "ayah-study": {
      if(parts.length!==3)break;
      const surah=integer(parts[0],1,114), ayah=integer(parts[1],0,286), kind=parts[2];
      if(kind==="words") return corpusLinks(await list("SELECT w.id,word,text,meaning_en,root,lemma,dictionary_word"+corpusFrom+"WHERE surah=? AND ayah=? ORDER BY word,id",[surah,ayah],page));
      const ref=surah+":"+ayah;
      if (kind === "gharib") return {items: await gharibStudy(ref)};
      if (kind === "rhetoric") {
        const [notes, sections] = await Promise.all([
          studyNotes("rhetoric", ref), irabForTab(surah, ayah, "rhetoric"),
        ]);
        if (!sections.length) required(notes[0]);
        return { sections, items: notes.map(({content,...item})=>({...item,text:content})) };
      }
      if (kind === "grammar") {
        const { data: sentences, meta: grammar } = await sourceEntry("grammar", ref);
        return { ref, sections: await irab(surah, ayah), sentences, source: grammar.source, version: grammar.version, dump: grammar.dump };
      }
      if (kind === "abrogation") {
        const entry = required((await studyNotes("abrogation", ref))[0]);
        return { noteId:entry.noteId,entryId:entry.entryId,text:entry.content,page:entry.page,...entry.meta };
      }
      if (kind === "counts") {
        const counts = required((await rows(`
        SELECT (SELECT COUNT(*) FROM quran_study_links WHERE dataset='gharib' AND surah=? AND ayah=?) AS gharib,
          EXISTS(SELECT 1 FROM quran_study_links WHERE dataset='rhetoric' AND surah=? AND ayah=?) AS rhetoric,
          EXISTS(SELECT 1 FROM quran_study_links WHERE dataset='abrogation' AND surah=? AND ayah=?) AS abrogation,
          (SELECT COUNT(*) FROM hadiths_sim s WHERE s.hadithId1=h.id AND ${similarAyat}) AS similar,
          (SELECT COUNT(DISTINCT o.phrase_id) FROM quran_mutashabihat_occurrences o WHERE o.hadith_id=h.id
           AND EXISTS (SELECT 1 FROM quran_mutashabihat_occurrences m WHERE m.phrase_id=o.phrase_id AND m.hadith_id<>h.id)) AS phrases
        FROM hadiths h JOIN books b ON h.bookId=b.id WHERE b.alias='quran' AND h.num=? LIMIT 1`,[surah,ayah,surah,ayah,surah,ayah,ref]))[0]);
        if (!Number(counts.rhetoric) && (await irabForTab(surah, ayah, "rhetoric")).length)
          counts.rhetoric = "1";
        return counts;
      }
      if (kind === "similar" || kind === "phrase-groups") {
        const work = await book(String(req.query.work || defaultTranslationAlias), "trans");
        if (kind === "similar")
          return list(`SELECT ${relatedFields},s.matched_words_count,s.coverage,s.similarity_score
            FROM hadiths h JOIN books b ON h.bookId=b.id JOIN hadiths_sim s ON s.hadithId1=h.id
            JOIN hadiths d ON d.id=s.hadithId2 ${chapterJoin} ${translationJoin}
            WHERE b.alias='quran' AND h.num=? AND ${similarAyat}
            ORDER BY s.similarity_ordinal,s.id`, [work.shortName_en,work.id,ref],page);
        const groups = await list(`SELECT p.id,o.hadith_id,o.word_from,o.word_to,
            p.occurrence_count,p.ayah_count,p.surah_count
          FROM books b JOIN hadiths h ON h.bookId=b.id
          JOIN quran_mutashabihat_occurrences o ON o.hadith_id=h.id
          JOIN quran_mutashabihat_phrases p ON p.id=o.phrase_id
          WHERE b.alias='quran' AND h.num=? AND o.occurrence_ordinal=(
            SELECT MIN(x.occurrence_ordinal) FROM quran_mutashabihat_occurrences x
            WHERE x.phrase_id=o.phrase_id AND x.hadith_id=h.id)
          AND EXISTS (SELECT 1 FROM quran_mutashabihat_occurrences x WHERE x.phrase_id=p.id AND x.hadith_id<>h.id)
          ORDER BY o.ayah_phrase_ordinal,p.id`,[ref],page);
        if (!groups.items.length) return groups;
        const ids = groups.items.map(group => group.id);
        const matches = await rows(`SELECT m.phrase_id,${relatedFields} FROM
          (SELECT DISTINCT phrase_id,hadith_id FROM quran_mutashabihat_occurrences
           WHERE hadith_id<>? AND phrase_id IN (${ids.map(() => "?").join(",")})) m
          JOIN hadiths d ON d.id=m.hadith_id ${chapterJoin} ${translationJoin}
          ORDER BY m.phrase_id,d.h1,d.numInChapter`,[work.shortName_en,groups.items[0].hadith_id,...ids,work.id]);
        return {...groups, items: groups.items.map(group => ({
          ...group, matches: matches.filter(match => match.phrase_id === group.id)
        }))};
      }
      if(kind==="phrases")return list(`SELECT DISTINCT o.phrase_id,o.word_from,o.word_to,d.num ref,m.word_from match_from,m.word_to match_to,d.id,d.body
        FROM books b JOIN hadiths h ON h.bookId=b.id JOIN quran_mutashabihat_occurrences o ON o.hadith_id=h.id
        JOIN quran_mutashabihat_occurrences m ON m.phrase_id=o.phrase_id AND m.hadith_id<>h.id JOIN hadiths d ON d.id=m.hadith_id
        WHERE b.alias='quran' AND h.num=? ORDER BY o.word_from,o.phrase_id,d.num,m.word_from`,[ref],page);
      break;
    }
    case "relationships":
      return list(
        `SELECT h.num ref,d.num target,s.matched_words_count,s.coverage,s.similarity_score
        FROM hadiths_sim s JOIN hadiths h ON h.id=s.hadithId1 JOIN hadiths d ON d.id=s.hadithId2
        WHERE ${similarAyat} ORDER BY s.hadithId1,s.similarity_ordinal,s.id`,
        [],
        page,
      );
    case "study-index":
      return list(
        `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.start,t.end,t.title,t.title_en,t.intro,t.intro_en,t.count
        FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.h1>0 AND t.quran_subdivision IS NULL
        ORDER BY ${quranHeadingOrder}`,
        [],
        page,
      );
    case "contents": {
      await initialize();
      const source = quranTocSubdivisions;
      const [juz, manzil, headings] = await Promise.all([
        source.juzRows(), source.manzilRows(),
        rows(`SELECT t.id,t.bookId,t.h1,t.h2,t.h3,t.level,t.start,t.count,t.title,t.title_en,
          t.surah_revelation revelation,t.quran_subdivision division FROM toc t JOIN books b ON b.id=t.bookId
          WHERE b.alias='quran' AND (t.h1<>0 OR (${authoredIntroduction})) ORDER BY ${quranHeadingOrder}`),
      ]);
      const articles = [];
      const surahs = [], sections: Record<number, object[]> = {}, subsections: Record<number, object[]> = {};
      for (const h of headings) {
        if (h.division) continue;
        if (Number(h.h1) === 0) {
          articles.push({id:h.id, h2:h.h2, title:h.title, title_en:h.title_en});
          continue;
        }
        if (h.level === 1) {
          surahs.push({id:h.id, number:h.h1, title:h.title, title_en:h.title_en, revelation:h.revelation});
          continue;
        }
        if (!h.start || !h.count || Number(h.h2) < 1) continue;
        const start = Number(String(h.start).split(":")[1]);
        const groups = h.level === 3 ? subsections : sections;
        (groups[Number(h.h1)] ||= []).push({id:h.id, section:Number(h.h2), ...(h.level === 3 && {subsection:Number(h.h3)}),
          title:h.title, title_en:h.title_en, start, end:start + Number(h.count) - 1});
      }
      const divisionRows = (items: Record<string, any>[]) => items.map(item => ({
        ...item, editingId: item.id,
      }));
      return { bookId: headings[0]?.bookId, juz: divisionRows(juz), manzil: divisionRows(manzil), sections, subsections, surahs, introductions: numberArticles(articles) };
    }
    case "navigation": {
      const surahs =
        await rows(`SELECT t.h1 number,t.title,t.title_en,t.surah_ayahs ayahs,t.surah_aliases aliases
        FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.level=1 AND t.quran_subdivision IS NULL ORDER BY t.h1`);
      const subdivisions = await quranSubdivisions();
      return { surahs, subdivisions, pages: 604 };
    }
    case "introductions":
      return list(
        `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.title,t.title_en,t.intro,t.intro_en
        FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias=? AND b.hidden=0 AND
        (COALESCE(t.intro,'')<>'' OR COALESCE(t.intro_en,'')<>'') ORDER BY t.ordinal,t.id`,
        [parts[0]],
        page,
      );
  }
  throw new HttpError(404, "Unknown Quran resource");
}

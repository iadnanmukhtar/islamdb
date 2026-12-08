import translationRecords from "../../hadith/services/translationRecords.js";
import { indexedReaderRows } from "../../reader/detailIndex.js";
import { rows } from "../../../db.js";
import { normalizeIdArray, normalizeTafsirBookmarkArray } from "../bookmarkKeys.js";
type Bookmark = { type: string; ref: string; title: string; url: string; body?: string; bodyAr?: string; titleAr?: string; startRef?: string; range?: string };
type Metadata = Record<string, Bookmark>;
import express from "express";
import Tafsir from "../../quran/services/Tafsir.js";
import QuranTocSubdivisions from "../../quran/services/QuranTocSubdivisions.js";
import debugModule from "../../reader/services/Debug.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:Bookmarks');

const router = express.Router();
const MAX_BOOKMARKS = 100;

router.post('/metadata', async function (req, res, next) {
  try {
    if (Array.isArray(req.body?.hadithIds) && !req.body.headingIds?.length && !req.body.tafsirRefs?.length) {
      const hadiths = await reportPreviews(req.body.hadithIds);
      return res.json({ hadiths, headings: {}, tafsirs: {} });
    }
    const hadithIds = normalizeIdArray(req.body?.hadithIds, MAX_BOOKMARKS);
    const headingIds = normalizeIdArray(req.body?.headingIds, MAX_BOOKMARKS);
    const tafsirRefs = normalizeTafsirBookmarkArray(req.body?.tafsirRefs, MAX_BOOKMARKS);
    const [hadiths, headings, tafsirs] = await Promise.all([
      metadataForHadiths(hadithIds),
      metadataForHeadings(headingIds),
      metadataForTafsirs(tafsirRefs)
    ]);
    res.json({ hadiths, headings, tafsirs });
  } catch (err) {
    debug.error(`Error loading bookmark metadata: ${err instanceof Error ? err.stack : err}`);
    next(err);
  }
});

export default router;

// Report-only requests use the base tables and retain bilingual preview fields.
async function reportPreviews(rawIds: unknown[]) {
  const ids = [...new Set<number>(rawIds.map(Number).filter((id: number) => Number.isSafeInteger(id) && id > 0))].slice(0, MAX_BOOKMARKS);
  const reports = ids.length ? await indexedReaderRows("bookmark-preview", ids.map(String), ids => rows(`SELECT h.id,h.num,h.title_en,h.title,IF(b.alias='quran',h.body,NULL) body,IF(b.alias='quran',h.body_en,NULL) body_en,b.alias,b.type
    FROM hadiths h JOIN books b ON b.id=h.bookId
    WHERE b.hidden=0 AND h.id IN (${ids.map(() => "?").join(",")})`, ids), row => String(row.id)) : [];
  return Object.fromEntries(reports.map(row => {
    const ref = row.alias + ":" + row.num;
    const quran = row.alias === "quran";
    return [row.id, {
      ref, url: "/" + ref, type: quran ? "quran" : row.type,
      title: row.title_en || ref, titleAr: row.title || "",
      ...(quran && { body: row.body_en, bodyAr: row.body }),
    }];
  }));
}

function clean(value: unknown) {
  return (value || '').toString().replace(/\s+/g, ' ').trim();
}

async function metadataForHadiths(ids: number[]) {
  if (!ids.length) return {};
  const rows = await indexedReaderRows("bookmark-metadata", ids.map(String), async missing => {
    const records = await translationRecords.byIds(missing);
    return records.map(({hId, book_alias, num, ref, title_en, title, body, body_en}) => ({
      hId, book_alias, num, ref, title_en, title,
      ...(book_alias === 'quran' || clean(ref).startsWith('quran:') ? {body, body_en} : {}),
    }));
  }, row => String(row.hId), row => {
    const book = runtime.booksByAlias.get(row.book_alias);
    return !!book && !Number(book.hidden);
  });
  return rows.reduce<Metadata>((acc, row) => {
    const isQuran = row.book_alias === 'quran' || clean(row.ref).startsWith('quran:');
    const ref = isQuran ? clean(row.ref || row.num) : `${row.book_alias}:${clean(row.num)}`;
    const entry: Bookmark = {
      type: isQuran ? 'quran' : 'hadith',
      ref,
      title: clean(row.title_en) || ref,
      url: isQuran ? `/${ref}` : `/${row.book_alias}:${clean(row.num)}`
    };
    if (isQuran) {
      entry.body = clean(row.body_en);
      entry.bodyAr = clean(row.body);
    }
    acc[String(row.hId)] = entry;
    return acc;
  }, {});
}

async function metadataForHeadings(ids: number[]) {
  if (!ids.length) return {};
  const [rows, quranSubdivisions, manzilRows] = await Promise.all([
    runtime.query(`
      SELECT id, hId, tId, book_alias, ref, path, h1, h1_title_en, h1_title, h2, h2_title_en, h2_title, h3, h3_title_en, h3_title, level
      FROM v_toc
      WHERE id IN (${ids.join(',')})
         OR hId IN (${ids.join(',')})
         OR tId IN (${ids.join(',')})
    `),
    runtime.query(`
      SELECT id, quran_subdivision, h1 AS num, title_en, title, start
      FROM toc
      WHERE bookId=(SELECT id FROM books WHERE alias='quran' LIMIT 1)
        AND quran_subdivision IN ('juz', 'manzil')
        AND id IN (${ids.join(',')})
    `),
    QuranTocSubdivisions.manzilRows()
  ]);
  const metadata = quranSubdivisions.reduce<Metadata>((acc, row) => {
    addQuranDivisionMetadata(acc, row, clean(row.quran_subdivision));
    return acc;
  }, {});
  (manzilRows || [])
    .filter(row => ids.includes(Number(row.id)))
    .forEach(row => addQuranDivisionMetadata(metadata, row, 'manzil'));
  return rows.reduce<Metadata>((acc, row) => {
    if (metadata[String(row.id)]) return acc;
    const level = Number(row.level);
    const isSurah = row.book_alias === 'quran' && level === 1;
    const title = level >= 3
      ? clean(row.h3_title_en)
      : (level >= 2 ? clean(row.h2_title_en) : clean(row.h1_title_en));
    const titleAr = level >= 3
      ? clean(row.h3_title)
      : (level >= 2 ? clean(row.h2_title) : clean(row.h1_title));
    const ref = isSurah
      ? `quran:${clean(row.h1)}`
      : (clean(row.ref) || `${row.book_alias}:${clean(row.h1)}${row.h2 ? `.${clean(row.h2)}` : ''}${row.h3 ? `.${clean(row.h3)}` : ''}`);
    const entry: Bookmark = {
      type: isSurah ? 'surah' : (level === 1 ? 'chapter' : (level === 2 ? 'section' : 'subsection')),
      ref,
      title: title || ref,
      titleAr,
      url: row.path ? `/${row.path}` : ''
    };
    [row.id, row.hId, row.tId].forEach((key) => {
      if (Number.isInteger(Number(key)) && Number(key) > 0) acc[String(key)] = entry;
    });
    return acc;
  }, metadata);
}

function addQuranDivisionMetadata(acc: Metadata, row: Record<string, unknown>, subdivision: string) {
  const num = clean(row.num);
  const isJuz = subdivision === 'juz';
  const ref = `${subdivision}:${num}`;
  const startParts = clean(row.start).split(':');
  const startRef = startParts.length >= 2 ? `quran:${startParts[0]}:${startParts[1]}` : '';
  const startUrl = startParts.length >= 2 ? `/quran:${startParts[0]}:${startParts[1]}` : '';
  acc[String(row.id)] = {
    type: 'quran-range',
    ref,
    startRef,
    title: isJuz ? `Juz ${num}` : `Manzil ${num}`,
    titleAr: clean(row.title),
    url: startUrl
  };
}

async function metadataForTafsirs(refs: string[]) {
  if (!refs.length) return {};
  const entries = await Promise.all(refs.map(resolveTafsirBookmark));
  return entries.filter(item => item !== null).reduce<Metadata>((acc, item) => {
    const alias = item.tafsir.slug || item.tafsir.alias;
    const range = `${item.surah.num}:${item.startAyah}${item.endAyah > item.startAyah ? `-${item.endAyah}` : ''}`;
    acc[item.key] = {
      type: 'tafsir',
      ref: `quran:${range}`,
      range,
      title: Tafsir.displayShortName(item.tafsir, 'en'),
      titleAr: Tafsir.displayShortName(item.tafsir, 'ar'),
      url: Tafsir.passageUrl(item.tafsir, item.surah.num, item.startAyah, item.endAyah) || `/quran/tafsir/${alias}/quran:${range}`
    };
    return acc;
  }, {});
}

async function resolveTafsirBookmark(ref: string) {
  const [tafsirRef, surahPart, ayahPart] = ref.split(':');
  const surahNum = Number(surahPart);
  const ayahNum = Number(ayahPart);
  const tafsir = await Tafsir.resolveTafsir(tafsirRef);
  const surah = (runtime.surahs || []).find(item => Number(item.num) === surahNum);
  if (!tafsir || !surah || !Number.isInteger(ayahNum) || ayahNum < 1)
    return null;
  let entries: {startAyah: number; endAyah: number}[] = [];
  if (tafsir.source === 'local') {
    try {
      entries = await Tafsir.tafsirEntries(tafsir, surahNum, ayahNum);
    } catch (err) {
      entries = [];
    }
  }
  const startAyah = entries.length ? Math.min(...entries.map(entry => Number(entry.startAyah))) : ayahNum;
  const endAyah = entries.length ? Math.max(...entries.map(entry => Number(entry.endAyah))) : ayahNum;
  return {
    key: ref,
    tafsir,
    surah,
    ayah: ayahNum,
    startAyah,
    endAyah,
    url: Tafsir.passageUrl(tafsir, surahNum, startAyah, endAyah)
  };
}

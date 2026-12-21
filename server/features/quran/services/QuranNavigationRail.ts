import QuranMushaf from "./QuranMushaf.js";
import QuranTocSubdivisions from "./QuranTocSubdivisions.js";
import Utils from "../../reader/services/Utils.js";
import { sectionForAyah } from "../studyOutline.js";
import { tafsirRanges } from "../tafsirContents.js";
import { coveredSurahs, coveredDivisions, firstCoveredRange, isReverseSurahOrder } from "../../../../shared/tafsir-order.js";
import { cachedReader } from "../../../http/readerCache.js";
import type { RequestHandler } from "express";
import runtime from "../../../runtime.js";

async function data() {
  const [juz, manzil, info] = await Promise.all([QuranTocSubdivisions.juzRows(), QuranTocSubdivisions.manzilRows(), QuranMushaf.info()]);
  return {
    surahs: (runtime.surahs || []).map(s => ({ num: Number(s.num), name: s.name_en, arabic: s.name_ar, aliases: s.aliases || [s.alias].filter(Boolean), ayahs: Number(s.ayahs) })),
    manzil: manzil.map((m: { num: number; startSurah?: number; start: string }) => {
      // Match the Quran TOC: each Manzil is named by its opening Surah.
      const startSurah = Number(m.startSurah) || Number(String(m.start || '').split(':')[0]);
      const surah = (runtime.surahs || []).find(s => Number(s.num) === startSurah);
      return { num: Number(m.num), title: surah && surah.name_ar || '', ref: m.start };
    }),
    juz: await Promise.all(juz.map(async (j: { num: number; start: string; title: string }) => {
      const [surah, ayah] = j.start.split(':');
      return { num: Number(j.num), title: j.title, ref: j.start, startPage: await QuranMushaf.pageForRef(surah, ayah) };
    })),
    pages: Number(info && info.number_of_pages) || 604
  };
}

async function tafsirData(work: Record<string, unknown>) {
  const [drawer, ranges, mappings, juz, manzil] = await Promise.all([
    cachedReader(["quran", "/drawer"], data), tafsirRanges(work), QuranMushaf.referenceMappings(),
    QuranTocSubdivisions.juzRows(), QuranTocSubdivisions.manzilRows(),
  ]);
  const reverse = isReverseSurahOrder(work);
  const pages = new Map<number, { num: number; ref: string; juz?: number }>();
  const order = coveredSurahs(ranges, reverse);
  const surahs = order.flatMap(num => {
    const chapter = drawer.surahs.find(row => row.num === num);
    if (!chapter) return [];
    const coveredAyahs = Array.from({length: chapter.ayahs}, (_, index) => index + 1)
      .filter(ayah => firstCoveredRange(ranges, num, ayah, ayah));
    // A physical page may include several surahs, or begin before coverage.
    // Retain its first covered ayah in reading order.
    for (const ayah of coveredAyahs) {
      const ref = num + ":" + ayah;
      const span = mappings.get(ref);
      if (!span) continue;
      for (let page = span.first; page <= span.last; page++) {
        if (pages.has(page)) continue;
        const group = drawer.juz.findLast(row => row.startPage && row.startPage <= page);
        pages.set(page, { num: page, ref, juz: group?.num });
      }
    }
    return [{ ...chapter, coveredAyahs }];
  });
  function divisions<T extends { num: number }>(items: T[], bounds: {num: number; start: string; end: string}[]) {
    return coveredDivisions(bounds, ranges, reverse).flatMap(({division, passages: [first]}) => {
      const row = items.find(item => item.num === division.num);
      return row ? [{ ...row, target: first.surah + ":" + first.ayah }] : [];
    });
  }
  return { ...drawer, surahs, juz: divisions(drawer.juz, juz), manzil: divisions(drawer.manzil, manzil),
    pageTargets: [...pages.values()] };
}

const navigate: RequestHandler = async (req, res, next) => {
  try {
    // Legacy reader links must not manufacture a review item from reading context.
    if (req.query.mode === 'review') return res.redirect(302, Utils.quranUrl(req, '/quran/review'));
    let ref = String(req.query.ref || '');
    let page;
    if (req.query.page !== undefined) {
      page = Number(req.query.page);
      const info = await QuranMushaf.info();
      if (!Number.isInteger(page) || page < 1 || page > Number(info && info.number_of_pages))
        return res.status(400).send('Invalid Quran page');
      const sheet = await QuranMushaf.page(page);
      const word = sheet && sheet.lines.flatMap(line => line.words || []).find(w => !w.is_ayah_marker);
      if (!word) return res.status(404).send('Quran page unavailable');
      ref = `${word.surah}:${word.ayah}`;
    }
    const match = /^(\d+):(\d+)$/.exec(ref);
    const surah = match && (runtime.surahs || []).find(s => Number(s.num) === Number(match[1]));
    if (!surah || Number(match[2]) < (Number(match[1]) === 1 ? 0 : 1) || Number(match[2]) > Number(surah.ayahs))
      return res.status(400).send('Invalid Quran ayah');
    ref = `${Number(match[1])}:${Number(match[2])}`;
    const book = /^[A-Za-z0-9_-]+$/.test(String(req.query.book || '')) ? String(req.query.book) : '';
    let target = `/quran:${ref}`;
    if (['mushaf', 'memorize'].includes(String(req.query.mode))) {
      page = page || await QuranMushaf.pageForRef(Number(match[1]), Math.max(1, Number(match[2])));
      if (!page) return res.status(404).send('Quran page unavailable');
      target = `/quran/page/${page}?ayah=${ref}`;
      if (req.query.mode === 'memorize' || req.query.memorize !== undefined) target += '&memorize';
    } else if (req.query.mode === 'tafsir' && book) {
      target = `/quran/tafsir/${encodeURIComponent(book)}/quran:${ref}`;
    } else if (req.query.mode === 'translations') {
      target = `/quran/translations/quran:${ref}`;
    } else if (book) {
      target = `/quran/${encodeURIComponent(book)}/quran:${ref}`;
    }
    // Tafsir addresses ayat directly. Only Study uses the H2 number in the path.
    if (req.query.destination === 'passage' && !['mushaf', 'memorize', 'translations', 'tafsir'].includes(String(req.query.mode))) {
      const section = await sectionForAyah(Number(match[1]), Number(match[2]));
      if (!section || !Number.isInteger(Number(section)) || Number(section) < 1)
        return res.status(404).send('Quran passage unavailable');
      const prefix = book ? `/quran/${encodeURIComponent(book)}` : '/quran';
      target = `${prefix}/${Number(match[1])}/${Number(section)}`;
    }
    if (req.query.ayat !== undefined && !['mushaf', 'memorize'].includes(String(req.query.mode))) target += '?ayat';
    return res.redirect(302, Utils.quranUrl(req, target));
  } catch (err) { next(err); }
}

export default { data, tafsirData, navigate };

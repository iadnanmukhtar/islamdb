import { irabRevision } from "./irab.js";
import { sourceRecords, sourceEntry } from "./quranpedia.js";
import { defaultTranslationAlias } from "../../../shared/quran-translation.js";
import mushafBooks from "./services/QuranMushafBooks.js";
import { ayahReadings } from "./ayahReadings.js";
import { riwayat, pageEdition } from "../../../shared/riwayat.js";
import { recitationCatalog, recitationAudio } from "./recitations.js";
import { dictionaryAlphabet, dictionaryResource, dictionaryRevision } from "../../../shared/dictionary-key.js";
import { browseDictionary, dictionary, dictionarySamples } from "./dictionary.js";
import { catalogResponseVersion } from "../search/catalogSuggestions.js";
import { scriptPassage, scriptRefs, scriptSlug } from "./scriptText.js";
import tafsirModule from "./services/Tafsir.js";
import quranNavigationRail from "./services/QuranNavigationRail.js";
import { cachedReader, sendCachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { HttpError, integer, pageOf, rows } from "../../db.js";
import { initialize, initializeDomain } from "../study/studyGateway.js";
import { sendPublic, setReaderPolicy } from "../../http/sendPublic.js";
import { mushaf, mushafCacheEntry, passage, surahLength } from "./passages.js";
import { dictionaryVerses, quranResource } from "./quran.js";
import { passageResponseVersion } from "./studyOutline.js";
import { isLocalReverseTafsir } from "../../../shared/tafsir-order.js";

export const quranRoutes = Router();
quranRoutes.get("/reader/quran/riwayat-help", async (_req, res) => {
  res.json((await sourceEntry("riwayat-help","variants")).data);
});
quranRoutes.get("/reader/quran/reading-names", initializeDomain, async (_req, res) => {
  const [surahs, boundaries] = await Promise.all([sourceRecords("surahs"), sourceRecords<string>("boundaries")]);
  res.json({ ...mushafBooks.data(), surahs, boundaries });
});
quranRoutes.get(["/reader/quran/dictionary", "/reader/quran/dictionary/:word"], async (req, res) => {
  const offset = req.query.offset === undefined ? 0 : integer(String(req.query.offset), 0, 100000);
  if (!req.params.word && req.query.letter !== undefined) {
    const letter = String(req.query.letter);
    if (letter.length !== 1 || !dictionaryAlphabet.includes(letter))
      throw new HttpError(400, "Invalid dictionary letter");
    res.json(await browseDictionary(letter, offset));
    return;
  }
  const data = await dictionary(String(req.params.word || req.query.q || ""), !!req.params.word,
    req.query.match === "contains", offset);
  if (req.params.word) return res.json(data);
  await initialize();
  res.json({ ...data, dictionaryName: mushafBooks.data()?.dictionary.name_en });
});

quranRoutes.get("/reader/quran/dictionary/:word{/:sense}/verses", async (req, res) => {
  const offset = integer(String(req.query.offset ?? 0), 0, 6236);
  const {page,positions,nextOffset,referenceLabel,chapter}=await dictionarySamples(req.params.word, offset,req.params.sense);
  const verses = await dictionaryVerses(page, String(req.query.work || defaultTranslationAlias));
  res.json({ items: verses.map(v=>{
    const highlights = positions.get(v.ref);
    // Warsh omits هو at 57:24 and reads وأن instead of أو أن at 40:26. Use the corpus reading when that word is requested.
    if ((v.ref === "57:24" && highlights?.[9]) || (v.ref === "40:26" && highlights?.[12])) v.body_warsh = null;
    return {...v, highlights, referenceLabel:referenceLabel(v.ref), chapter:chapter(v.ref)};
  }), nextOffset });
});

quranRoutes.get("/reader/quran/dictionary/:word/:sense", async (req,res) => {
  res.json(await dictionary(req.params.word,true,false,0,req.params.sense));
});

quranRoutes.get("/reader/quran/settings/:collection", initializeDomain, async (req, res) => {
  const tafsir = tafsirModule;
  const collection = req.params.collection;
  if (collection !== "translations" && collection !== "tafsirs")
    throw new HttpError(404, "Unknown Settings collection");
  await sendCachedReader(res, ["book-settings-list", collection], async () => {
    const books = collection === "translations" ? await tafsir.visibleTranslations() : await tafsir.visibleTafsirs();
    const fields = ["alias", "slug", "lang", "languages", "shortName_en", "name_en", "name", "author_en", "author", "death", "published_year", "publisher", "ordinal", "size"];
    return books.map((book: Record<string, unknown>) =>
      Object.fromEntries(fields.map(field => [field, book[field]])));
  }, collection === "tafsirs" ? dictionaryRevision + irabRevision : undefined);
});
quranRoutes.get("/reader/quran/drawer", initializeDomain, (_req,res) => sendCachedReader(res, ["quran", "/drawer"], quranNavigationRail.data, passageResponseVersion));
quranRoutes.get("/reader/quran/drawer/:slug", initializeDomain, async (req, res) => {
  const work = await tafsirModule.resolveTafsir(String(req.params.slug));
  if (!work || !isLocalReverseTafsir(work))
    throw new HttpError(404, "Tafsir navigation unavailable");
  await sendCachedReader(res, ["tafsir-drawer", work.id], () => quranNavigationRail.tafsirData(work), passageResponseVersion);
});
quranRoutes.get("/reader/quran/navigate", initializeDomain, quranNavigationRail.navigate);
quranRoutes.get("/reader/quran/riwayah/:slug/:page", async (req, res) => {
  const page = integer(req.params.page, 3, 604);
  const id = riwayat.find(r => r[1] === req.params.slug)?.[1];
  const edition = id && pageEdition(id,page);
  if (!id || !edition) throw new HttpError(404, "Unknown text edition");
  const [row] = await rows(
    "SELECT page_words FROM quran_riwayah_pages WHERE riwayah=? AND page=? AND edition=?",
    [id, page, edition],
  );
  res.json({ reading: id, page, words: row?.page_words ?? null });
});
quranRoutes.get("/reader/quran/page-data/:page", async (req, res) => {
  await sendCachedReader(res, ...mushafCacheEntry(req.params.page), dictionaryRevision);
});
quranRoutes.get("/reader/quran/page-batch/:pages", async (req, res) => {
  const pages = req.params.pages.split(",");
  if (pages.length > 5)
    throw new HttpError(400, "Request at most five pages at once");
  const sheets = await Promise.all(pages.map(mushaf));
  setReaderPolicy(res, "quran.page");
  sendPublic(res, sheets);
});
quranRoutes.get("/reader/quran/reading-differences/:surah/:ayah", async (req, res) => {
  const surah = integer(req.params.surah, 1, 114);
  const ayah = integer(req.params.ayah, 1, await surahLength(surah));
  res.json(await ayahReadings(surah, ayah));
});
quranRoutes.get("/reader/quran/recitations/:surah/:ayah{/:id}", async (req, res) => {
  const surah = integer(req.params.surah, 1, 114);
  const ayah = integer(req.params.ayah, 1, await surahLength(surah));
  if (!req.params.id) return res.json(await recitationCatalog(surah, ayah));
  const id = integer(req.params.id, 1, 99);
  res.json((await recitationAudio(surah, ayah, id)).urls);
});

quranRoutes.get("/reader/quran/audio/:surah/:ayah", async (req, res) => {
  const s = integer(req.params.surah, 1, 114),
    a = integer(req.params.ayah, 0, 286);
  await sendCachedReader(res, ["quran-audio", s, a], () => rows(
      `SELECT r.slug,r.reciter_name,t.audio_url,g.start_ms,g.end_ms FROM quran_recitation_segments g
    JOIN quran_recitations r ON r.id=g.recitation_id AND r.enabled=1 JOIN quran_recitation_tracks t ON t.recitation_id=r.id
    AND t.surah=g.surah WHERE g.surah=? AND g.ayah=? ORDER BY r.ordinal,r.id`,
      [s, a],
    ),
  );
});
// Public reading URLs resolve a requested ayah to its authored commentary entry.
// Printing needs every commentary entry overlapping the selected inclusive range.
quranRoutes.get("/reader/quran/tafsir/:alias/print/:surah/:from/:to", async (req, res) => {
  const { alias, surah, from, to } = req.params;
  if (![surah, from, to].every(value => /^\d+$/.test(value))) throw new HttpError(400, "Invalid Quran range");
  const page = pageOf(req.query);
  await sendCachedReader(res, ["tafsir-print", alias, surah, from, to, page], () => passage(surah, from, to, page, alias, "tafsir"));
});

quranRoutes.use("/reader/quran", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD")
    throw new HttpError(405, "Read-only resource");
  pageOf(req.query);
  const revision = /^\/(study-outline|study-index|page-outlines|contents)(?:\/|$)/.test(req.path)
    ? passageResponseVersion : dictionaryResource("/reader/quran" + req.path) ? dictionaryRevision : undefined;
  if (/^\/(study-outline|study-words|page-outlines|page-for-ref|contents|navigation)(?:\/|$)/.test(req.path)) {
    await sendCachedReader(res, ["quran", req.path], () => quranResource(req), revision);
  } else {
    const [kind, name, part] = req.path.slice(1).split("/");
    const build = () => quranResource(req);
    if (kind === "mushaf-search") return sendCachedReader(res, ["suggestions", "mushaf", req.query.q, req.query.part], build, catalogResponseVersion);
    if (kind === "text" && /^\/text\/(uthmani|indo-pak|warsh)\/(0|[1-9]|1\d|2[0-8])$/.test(req.path))
      return sendCachedReader(res, ["edition-text", name, Number(part)], build, revision);
    if (kind === "reciters" && req.path === "/reciters")
      return sendCachedReader(res, ["quran-audio", "reciters"], build);
    const script = kind === "script" && scriptSlug(name || "");
    if (script && req.path === "/script/" + name) {
      const surah = req.query.surah === undefined ? undefined : integer(req.query.surah, 1, 114);
      const refs = scriptRefs(req.query.refs);
      await initialize();
      if (surah) return sendCachedReader(res, ["script-surah", script, surah], () => scriptPassage(script, surah), surah === 37 ? revision : undefined);
      if (!refs.length) throw new HttpError(400, "Supply a surah or ayah references");
      // Each edition has 114 reusable surahs. A custom selection need not create another permanent server slot.
      const chapters = [...new Set(refs.map(ref => Number(ref.split(":")[0])))];
      const data = await Promise.all(chapters.map(chapter =>
        cachedReader(["script-surah", script, chapter], () => scriptPassage(script, chapter), chapter === 37 ? revision : undefined)));
      const wanted = new Set(refs);
      const select = <T>(entries: Record<string, T>[]) => Object.fromEntries(entries.flatMap(entry =>
        Object.entries(entry).filter(([ref]) => wanted.has(ref))));
      setReaderPolicy(res, "quran.ayah_scripts");
      return sendPublic(res, {script: data[0].script, ayahsByRef: select(data.map(row => row.ayahsByRef)),
        wordsByAyah: select(data.map(row => row.wordsByAyah))});
    }
    const qiraat = kind === "qiraat" || kind === "mushaf-qiraat";
    if (qiraat) {
      await initialize();
      res.locals.revalidateReader = true;
    }
    await sendCachedReader(res, ["quran-lookup", req.path, req.query], build,
      qiraat ? "qiraat-words-v5"
        : kind === "ayah-study" && /\/(counts|grammar|rhetoric|gharib|abrogation)$/.test(req.path) ? irabRevision + "-study-notes-v2"
        : kind === "ayah-study" && /\/(similar|phrase-groups)$/.test(req.path) ? "related-ayah-titles-v1"
        : revision);
  }
});

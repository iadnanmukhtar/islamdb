import { sendPublic, setReaderPolicy } from "../../../http/sendPublic.js";
import { cachedReader, sendCachedReader } from "../../../http/readerCache.js";
import { HttpError } from "../../../db.js";
import express from "express";
import QuranRecitations from "../services/QuranRecitations.js";
import runtime from "../../../runtime.js";

const router = express.Router();
router.get('/quran-audio/recitations', async function (req, res) {
  res.set("X-Robots-Tag", "noindex, nofollow");
  const build = async () => ({recitations: await QuranRecitations.list()});
  if ("flush" in req.query) return res.set("Cache-Control", "no-store").json(await build());
  await sendCachedReader(res, ["quran-audio", "recitations"], build);
});

router.get('/quran-audio/passage', async function (req, res) {
  const surah = Number(req.query.s);
  const ayahFrom = Number(req.query.from);
  const ayahTo = req.query.to === undefined ? ayahFrom : Number(req.query.to);
  const reciter = (req.query.reciter || req.query.recitation_id || req.query.recitationId || 'juhani').toString();
  const chapter = runtime.surahs.find(item => item.num === surah);
  if (!chapter || !/^[A-Za-z0-9_-]+$/.test(reciter) || !Number.isInteger(ayahFrom) || !Number.isInteger(ayahTo) ||
      ayahFrom < 1 || ayahTo < ayahFrom || ayahTo > chapter.ayahs) {
    res.status(400).json({ error: 'Invalid Quran audio request.' });
    return;
  }

  res.set("X-Robots-Tag", "noindex, nofollow");
  const end = chapter.ayahs;
  async function loadTrack() {
    const segments = await QuranRecitations.passage(reciter, surah, 1, end);
    if (!segments.length) throw new HttpError(404, "No Quran audio is available for this passage.");
    return segments;
  }
  const flush = "flush" in req.query;
  const track = flush ? await loadTrack() : await cachedReader(["quran-audio", "track", reciter, surah], loadTrack);
  const audio = track.filter(segment => segment.ayah >= ayahFrom && segment.ayah <= ayahTo);
  if (!audio.length) throw new HttpError(404, "No Quran audio is available for this passage.");
  const data = {reciter, surah, from: ayahFrom, to: ayahTo, audio, missing: []};
  if (flush) return res.set("Cache-Control", "no-store").json(data);
  setReaderPolicy(res, "quran.surah_audio");
  sendPublic(res, data);
});

export default router;

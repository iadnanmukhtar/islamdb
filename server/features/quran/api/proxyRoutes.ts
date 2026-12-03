import express, { type Request, type Response } from "express";
import QuranRecitations from "../services/QuranRecitations.js";
import runtime from "../../../runtime.js";

const router = express.Router();
function setStableProxyCache(req: Request, res: Response) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  if (req.query && 'flush' in req.query)
    res.setHeader('Cache-Control', 'no-store');
}

function validQuranRange(surah: number, from: number, to: number) {
  const chapter = runtime.surahs.find(item => item.num === surah);
  return !!chapter && Number.isInteger(from) && Number.isInteger(to)
    && from >= 1 && to >= from && to <= chapter.ayahs;
}

router.get('/quran-audio/recitations', async function (req, res) {
  setStableProxyCache(req, res);
  res.json({
    recitations: await QuranRecitations.list()
  });
});

router.get('/quran-audio/passage', async function (req, res) {
  const surah = Number(req.query.s);
  const ayahFrom = Number(req.query.from);
  const ayahTo = req.query.to === undefined ? ayahFrom : Number(req.query.to);
  const reciter = (req.query.reciter || req.query.recitation_id || req.query.recitationId || 'juhani').toString();
  if (!/^[A-Za-z0-9_-]+$/.test(reciter) || !validQuranRange(surah, ayahFrom, ayahTo)) {
    res.status(400).json({ error: 'Invalid Quran audio request.' });
    return;
  }

  const audio = await QuranRecitations.passage(reciter, surah, ayahFrom, ayahTo);
  if (audio.length < 1) {
    res.status(404).json({ error: 'No Quran audio is available for this passage.' });
    return;
  }
  setStableProxyCache(req, res);
  res.json({
    reciter: reciter,
    surah: surah,
    from: ayahFrom,
    to: ayahTo,
    audio: audio,
    missing: []
  });
});

export default router;

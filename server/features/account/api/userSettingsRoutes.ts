import express from "express";
import createError from "http-errors";
import GoogleAuth from "../services/GoogleAuth.js";
import UserSettings from "../services/UserSettings.js";
import QuranAyahMemorization from "../../quran/services/QuranAyahMemorization.js";
import debugModule from "../../reader/services/Debug.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:UserSettings');

const router = express.Router();
const MAX_SETTINGS_BYTES = 65535;

router.use(function noIndexUserSettingsResponses(req, res, next) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

async function verifyGoogle(req: express.Request, res: express.Response, next: express.NextFunction) {
  const optional = req.method === 'GET' && req.query && req.query.optional === '1';
  try {
    req.user = await GoogleAuth.verifyRequest(req, { allowSession: true });
    if (!req.user) {
      if (optional) {
        req.user = null;
        next();
        return;
      }
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    next();
  } catch (err) {
    debug.error(`Auth error: ${err instanceof Error ? err.stack : err}`);
    if (optional) {
      req.user = null;
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid authentication token.' });
  }
}

router.get('/quran-flags', verifyGoogle, async (req, res) => {
  res.json({ flags: await UserSettings.getQuranFlags(req.user!.uid) });
});

router.post('/quran-flags', verifyGoogle, async (req, res) => {
  res.json({ flags: await UserSettings.updateQuranFlags(req.user!, req.body) });
});

router.get('/history', verifyGoogle, async (req, res) => {
  res.json(await UserSettings.getHistory(req.user!.uid));
});

router.post('/history', verifyGoogle, async (req, res) => {
  res.json(await UserSettings.recordHistory(req.user!, req.body));
});

router.get('/', verifyGoogle, async function (req, res) {
  if (!req.user) {
    res.json({ settings: {} });
    return;
  }
  const settings = await UserSettings.getSettings(req.user!.uid);
  res.json({ settings });
});

router.put('/', verifyGoogle, async function (req, res, next) {
  const settings = req.body && req.body.settings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    next(createError(400, 'Settings must be a JSON object.'));
    return;
  }
  if (Buffer.byteLength(JSON.stringify(settings), 'utf8') > MAX_SETTINGS_BYTES) {
    next(createError(413, 'Settings payload is too large.'));
    return;
  }
  const previous = await UserSettings.getSettings(req.user!.uid);
  const previousRetention = Number(previous && previous.memorization && previous.memorization.fsrs && previous.memorization.fsrs.targetRetention);
  const saved = await UserSettings.saveSettings(req.user!, settings);
  const nextRetention = Number(saved && saved.memorization && saved.memorization.fsrs && saved.memorization.fsrs.targetRetention);
  const memorizationReschedule = previousRetention !== nextRetention
    ? await QuranAyahMemorization.rescheduleForTargetRetention(req.user!.uid, saved.memorization.fsrs)
    : null;
  res.json({ settings: saved, memorization_reschedule: memorizationReschedule });
});

export default router;

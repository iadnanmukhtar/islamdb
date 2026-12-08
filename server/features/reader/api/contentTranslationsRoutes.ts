import {requireUser} from "../../account/api/paymentAccess.js";
import express from "express";
import createError from "http-errors";
import ContentTranslations from "../services/ContentTranslations.js";
import PaymentConfig from "../../account/services/PaymentConfig.js";
import Payments from "../../account/services/Payments.js";
import UserPoints from "../../account/services/UserPoints.js";
import debugModule from "../services/Debug.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:ContentTranslationsRoute');

const router = express.Router();

router.use(function noIndexContentTranslationResponses(req, res, next) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});


function requestPayload(req: express.Request) {
  return {
    itemType: (req.body && (req.body.itemType || req.body.type)) || (req.query && (req.query.itemType || req.query.type)),
    itemId: (req.body && (req.body.itemId || req.body.id)) || (req.query && (req.query.itemId || req.query.id)),
    targetLanguage: (req.body && (req.body.targetLanguage || req.body.language || req.body.lang)) || (req.query && (req.query.targetLanguage || req.query.language || req.query.lang)),
    mode: (req.body && req.body.mode) || (req.query && req.query.mode) || 'translate',
    checkoutSessionId: (req.body && req.body.checkoutSessionId) || (req.query && req.query.checkoutSessionId)
  };
}

function requirePaymentsEnabled(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!PaymentConfig.contentTranslationsEnabled())
    return next(createError(503, 'Content translation is disabled.'));
  next();
}

function requireTranslationAccess(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (PaymentConfig.adminOnlyTranslations() && req.user!.admin !== true)
    return res.status(403).json({ error: 'Only admins can translate content.' });
  next();
}

router.get('/estimate', ...requireUser, requirePaymentsEnabled, requireTranslationAccess, async function (req, res) {
  const payload = requestPayload(req);
  const estimate = await ContentTranslations.estimate(req.user, payload.itemType, payload.itemId, payload.targetLanguage, payload.mode);
  res.setHeader('Cache-Control', 'no-store');
  res.json(estimate);
});

router.get('/available', requirePaymentsEnabled, async function (req, res) {
  const payload = requestPayload(req);
  const result = await ContentTranslations.available(payload.itemType, payload.itemId);
  res.json(result);
});

router.post('/', ...requireUser, requirePaymentsEnabled, requireTranslationAccess, async function (req, res, next) {
  const payload = requestPayload(req);
  try {
    const result = await ContentTranslations.translate(req.user!, payload.itemType, payload.itemId, payload.targetLanguage, payload.mode, {
      checkoutSessionId: payload.checkoutSessionId
    });
    if (!result.cached && result.points > 0)
      Object.assign(result, {autoRecharge: ("autoRecharge" in result && result.autoRecharge) || await Payments.maybeAutoRecharge(req.user!)});
    Object.assign(result, {balance: await UserPoints.balance(req.user)});
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    if (createError.isHttpError(err) && err.status === 402) {
      debug.error(`content translation payment error type=${payload.itemType || ''} id=${payload.itemId || ''} lang=${payload.targetLanguage || ''} mode=${payload.mode || 'translate'}: ${err instanceof Error ? err.stack : String(err)}`);
      res.status(402).json({ error: err.message || 'Payment required.', message: err.message || 'Payment required.' });
      return;
    }
    debug.error(`content translation request failed type=${payload.itemType || ''} id=${payload.itemId || ''} lang=${payload.targetLanguage || ''} mode=${payload.mode || 'translate'}: ${err instanceof Error ? err.stack : String(err)}`);
    next(err);
  }
});

router.get('/languages', async function (req, res) {
  const enabled = PaymentConfig.contentTranslationsEnabled();
  const languages = enabled ? (await PaymentConfig.loadLanguages()).filter(language => language.code !== 'ar') : [];
  res.json({
    enabled,
    features: {
      tafsir: enabled && PaymentConfig.contentTranslationEnabledForItemType('tafsir')
    },
    pricing: enabled ? {
      translatePointsPer1000Words: PaymentConfig.pointsPer1000Words('translate'),
      translateMinimumPoints: PaymentConfig.minimumPoints('translate')
    } : null,
    languages
  });
});

export default router;

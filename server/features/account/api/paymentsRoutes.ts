import {requireUser} from "./paymentAccess.js";
import express from "express";
import createError from "http-errors";
import PaymentConfig from "../services/PaymentConfig.js";
import Payments from "../services/Payments.js";
import UserPoints from "../services/UserPoints.js";
import debugModule from "../../reader/services/Debug.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:PaymentsRoute');

const router = express.Router();


function requirePaymentsEnabled(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!PaymentConfig.isEnabled())
    return next(createError(503, 'Payments are disabled.'));
  next();
}

router.get('/config', function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.json(Payments.publicConfig({}));
});

router.get('/summary', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const [balance, profile, ledger] = await Promise.all([
    UserPoints.balance(req.user),
    UserPoints.profile(req.user),
    UserPoints.ledger(req.user, 10)
  ]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    config: Payments.publicConfig({ user: req.user }),
    balance,
    profile,
    ledger
  });
});

router.post('/checkout', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const session = await Payments.createCheckoutSession(req.user!, req, {
    packageId: req.body && req.body.packageId,
    autoRecharge: req.body && req.body.autoRecharge === true,
    autoRechargeThreshold: req.body && req.body.autoRechargeThreshold,
    returnPath: req.body && req.body.returnPath
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json(session);
});

router.post('/content-translation-checkout', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const session = await Payments.createContentTranslationCheckoutSession(req.user!, req, {
    packageId: req.body && req.body.packageId,
    autoRecharge: req.body && req.body.autoRecharge === true,
    autoRechargeThreshold: req.body && req.body.autoRechargeThreshold,
    returnPath: req.body && req.body.returnPath,
    itemType: req.body && req.body.itemType,
    itemId: req.body && req.body.itemId,
    targetLanguage: req.body && req.body.targetLanguage,
    mode: req.body && req.body.mode
  });
  res.setHeader('Cache-Control', 'no-store');
  res.json(session);
});

router.delete('/content-translation-checkout/:sessionId', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const result = await Payments.cancelContentTranslationCheckout(req.user!, String(req.params.sessionId), req.body || {});
  res.setHeader('Cache-Control', 'no-store');
  res.json(result);
});

router.post('/portal', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const session = await Payments.createBillingPortalSession(req.user!, req);
  res.setHeader('Cache-Control', 'no-store');
  res.json(session);
});

router.post('/checkout-session/:sessionId', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const result = await Payments.reconcileCheckoutSessionForUser(req.user!, String(req.params.sessionId));
  res.setHeader('Cache-Control', 'no-store');
  res.json(result);
});

router.put('/auto-recharge', ...requireUser, requirePaymentsEnabled, async function (req, res) {
  const result = await Payments.updateAutoRecharge(req.user!, req.body || {});
  res.setHeader('Cache-Control', 'no-store');
  res.json(result);
});

router.post('/webhook', requirePaymentsEnabled, async function (req, res, next) {
  let event;
  try {
    event = Payments.constructWebhookEvent(req);
  } catch (err) {
    return next(createError(400, 'Invalid Stripe webhook signature.'));
  }
  try {
    if (event.type === 'checkout.session.completed')
      await Payments.fulfillCheckoutSession(event.data.object);
    else if (event.type === 'payment_intent.succeeded')
      await Payments.fulfillPaymentIntent(event.data.object);
    res.json({ received: true });
  } catch (err) {
    debug.error(`webhook ${event.type} failed: ${err instanceof Error ? err.stack : String(err)}`);
    next(err);
  }
});

router.get('/languages', async function (req, res) {
  const languages = await PaymentConfig.loadLanguages();
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    defaultLanguage: PaymentConfig.defaultLanguage(),
    languages
  });
});

export default router;

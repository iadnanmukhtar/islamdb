import type { RequestHandler } from "express";
import GoogleAuth from "../services/GoogleAuth.js";
import UserSettings from "../services/UserSettings.js";
import debugModule from "../../reader/services/Debug.js";
const debug = debugModule("hadithdb:PaymentsRoute");

export const requireUser: RequestHandler = async (req, res, next) => {
  try {
    let user = await GoogleAuth.verifyRequest(req, { allowSession: true });
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.admin !== true && await UserSettings.isAdminUser(user.uid))
      user = Object.assign({}, user, { admin: true });
    req.user = user;
    next();
  } catch (err) {
    debug.error(`auth error: ${err instanceof Error ? err.stack : err}`);
    res.status(401).json({ error: 'Invalid authentication token.' });
  }
};

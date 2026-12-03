import type { Request, Response, NextFunction } from "express";
import { prefix, sessionUser } from "../sessionStore.js";
import GoogleAuth from "./GoogleAuth.js";
import LocalAuth from "./LocalAuth.js";
import UserSettings from "./UserSettings.js";

const COOKIE = 'hadith_admin_session';

function privateResponse(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Vary', 'Cookie, Authorization');
  next();
}

async function authorize(req: Request, res: Response, next: NextFunction) {
  const bearer = GoogleAuth.getBearerToken(req);
  const persistent = bearer?.startsWith(prefix);
  let user;
  if (persistent && bearer) {
    // Resolves both the stored session and current membership from the database.
    // Let database failures reach the API's service-unavailable handler.
    user = await sessionUser(bearer);
  } else {
    try {
      user = bearer ? await GoogleAuth.verifyRequest(req)
        : LocalAuth.verifyToken(req.cookies?.[COOKIE]);
    } catch {
      return res.status(401).json({ error: 'Your session could not be verified. Please sign in again.' });
    }
  }
  if (!user) return res.status(401).json({ error: 'Please sign in again to edit this content.' });
  const admin = persistent ? user.admin : await UserSettings.isAdminUser(user.uid);
  if (!admin) return res.status(403).json({ error: 'Administrator access required.' });
  req.user = user;
  req.admin = true;
  req.editMode = true;
  next();
}

export default { COOKIE, authorize, privateResponse };

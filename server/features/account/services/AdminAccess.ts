import type { Request, Response, NextFunction } from "express";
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
  try {
    const bearer = GoogleAuth.getBearerToken(req);
    const user = bearer ? await GoogleAuth.verifyRequest(req)
      : LocalAuth.verifyToken(req.cookies && req.cookies[COOKIE]);
    if (!user) return res.status(401).send('Sign in as an administrator to access this page.');
    // Recheck current membership rather than trusting a cached admin flag.
    if (!await UserSettings.isAdminUser(user.uid)) return res.status(403).send('Administrator access required.');
    req.user = user;
    req.admin = true;
    req.editMode = true;
    next();
  } catch (error) {
    return res.status(401).send('Invalid or expired administrator session.');
  }
}

export default { COOKIE, authorize, privateResponse };

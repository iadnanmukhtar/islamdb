import { digest, prefix, prepare, sessionUser } from "../account/sessionStore.js";
import googleAuth from "../account/services/GoogleAuth.js";
import localAuth from "../account/services/LocalAuth.js";
import { randomBytes } from "node:crypto";
import express, { type Response } from "express";
import { communityAccessCookie } from "../../../shared/community-access.js";
import { recoveryCookie, recoveryRoute } from "../../../shared/session-recovery.js";
import { HttpError, pool, rows } from "../../db.js";

const google = googleAuth;
const local = localAuth;
export const accountSessions = express.Router();
const communityOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/community" } as const;
const recoveryOptions = { httpOnly: true, secure: true, sameSite: "strict", path: "/" } as const;
const maxAge = 400 * 86400_000;

function rememberSession(res: Response, token: string) {
  res.set("Cache-Control", "private, no-store");
  res.cookie(communityAccessCookie, digest(token).toString("hex"), { ...communityOptions, maxAge });
  res.cookie(recoveryCookie, token, { ...recoveryOptions, maxAge });
}

function clearSessionCookies(res: Response) {
  res.clearCookie(communityAccessCookie, communityOptions);
  res.clearCookie(recoveryCookie, recoveryOptions);
}

accountSessions.get("/community-access", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const token = google.getBearerToken(req);
  const proof = token?.startsWith(prefix) ? digest(token).toString("hex") : req.cookies?.[communityAccessCookie];
  if (typeof proof === "string" && /^[0-9a-f]{64}$/.test(proof)) {
    await prepare();
    const [active] = await rows("SELECT 1 FROM islamdb_account_sessions WHERE token_hash=UNHEX(?)", [proof]);
    if (active) return res.sendStatus(204);
  }
  if (token && !token.startsWith(prefix)) {
    const user = await google.verifyRequest(req).catch(() => null);
    if (user?.uid) return res.sendStatus(204);
  }
  res.set("WWW-Authenticate", 'Bearer realm="Community"').sendStatus(401);
});

accountSessions.post("/persistent", async (req, res) => {
  const previous = google.getBearerToken(req);
  let user;
  try { user = local.verifyToken(previous); } catch { /* Expired or invalid. */ }
  if (!user) throw new HttpError(401, "Please sign in again.");
  const token = prefix + randomBytes(32).toString("base64url");
  await prepare();
  await pool.execute("INSERT INTO islamdb_account_sessions (token_hash,profile) VALUES (?,?)",
    [digest(token), JSON.stringify(local.normalizeUser(user))]);
  rememberSession(res, token);
  res.json({ token });
});
// Only this same-origin exchange can use the cookie. All other API access
// continues to require an explicit bearer, including ordinary session checks.
accountSessions.post(recoveryRoute, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  if (req.get("sec-fetch-site") !== "same-origin" || req.get("authorization"))
    return res.sendStatus(403);
  const token = req.cookies?.[recoveryCookie];
  if (typeof token !== "string" || !token.startsWith(prefix)) return res.sendStatus(204);
  const user = await sessionUser(token);
  if (!user) {
    clearSessionCookies(res);
    return res.sendStatus(204);
  }
  res.json({ uid: user.uid, token, admin: user.admin === true });
});
accountSessions.get("/session", async (req, res, next) => {
  const token = google.getBearerToken(req);
  if (!token?.startsWith(prefix)) return next();
  const user = await sessionUser(token);
  if (user) rememberSession(res, token);
  else if (req.cookies?.[recoveryCookie] === token) clearSessionCookies(res);
  res.json({ status: 200, loggedIn: !!user, userId: user?.uid ?? null, admin: !!user?.admin, user });
});
accountSessions.post("/logout", async (req, res) => {
  const token = google.getBearerToken(req);
  if (token?.startsWith(prefix)) {
    await prepare();
    await pool.execute("DELETE FROM islamdb_account_sessions WHERE token_hash=?", [digest(token)]);
  }
  clearSessionCookies(res);
  res.json({ status: 200 });
});

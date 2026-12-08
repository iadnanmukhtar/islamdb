import { digest, prefix, prepare, sessionUser } from "../account/sessionStore.js";
import googleAuth from "../account/services/GoogleAuth.js";
import localAuth from "../account/services/LocalAuth.js";
import { randomBytes } from "node:crypto";
import express, { type Response } from "express";
import { communityAccessCookie } from "../../../shared/community-access.js";
import { HttpError, pool, rows } from "../../db.js";

const google = googleAuth;
const local = localAuth;
export const accountSessions = express.Router();
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/community" } as const;

function sendNavigationProof(res: Response, token: string) {
  res.set("Cache-Control", "private, no-store");
  res.cookie(communityAccessCookie, digest(token).toString("hex"), { ...cookieOptions, maxAge: 400 * 86400_000 });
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
  sendNavigationProof(res, token);
  res.json({ token });
});
accountSessions.get("/session", async (req, res, next) => {
  const token = google.getBearerToken(req);
  if (!token?.startsWith(prefix)) return next();
  const user = await sessionUser(token);
  if (user) sendNavigationProof(res, token);
  res.json({ status: 200, loggedIn: !!user, userId: user?.uid ?? null, admin: !!user?.admin, user });
});
accountSessions.post("/logout", async (req, res) => {
  const token = google.getBearerToken(req);
  if (token?.startsWith(prefix)) {
    await prepare();
    await pool.execute("DELETE FROM islamdb_account_sessions WHERE token_hash=?", [digest(token)]);
  }
  res.clearCookie(communityAccessCookie, cookieOptions);
  res.json({ status: 200 });
});

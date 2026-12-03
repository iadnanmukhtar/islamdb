import { digest, prefix, prepare, sessionUser } from "../account/sessionStore.js";
import googleAuth from "../account/services/GoogleAuth.js";
import localAuth from "../account/services/LocalAuth.js";
import { randomBytes } from "node:crypto";
import express from "express";
import { HttpError, pool } from "../../db.js";

const google = googleAuth;
const local = localAuth;
export const accountSessions = express.Router();
accountSessions.post("/persistent", async (req, res) => {
  const previous = google.getBearerToken(req);
  let user;
  try { user = local.verifyToken(previous); } catch { /* Expired or invalid. */ }
  if (!user) throw new HttpError(401, "Please sign in again.");
  const token = prefix + randomBytes(32).toString("base64url");
  await prepare();
  await pool.execute("INSERT INTO islamdb_account_sessions (token_hash,profile) VALUES (?,?)",
    [digest(token), JSON.stringify(local.normalizeUser(user))]);
  res.json({ token });
});
accountSessions.get("/session", async (req, res, next) => {
  const token = google.getBearerToken(req);
  if (!token?.startsWith(prefix)) return next();
  const user = await sessionUser(token);
  res.json({ status: 200, loggedIn: !!user, userId: user?.uid ?? null, admin: !!user?.admin, user });
});
accountSessions.post("/logout", async (req, res) => {
  const token = google.getBearerToken(req);
  if (token?.startsWith(prefix)) {
    await prepare();
    await pool.execute("DELETE FROM islamdb_account_sessions WHERE token_hash=?", [digest(token)]);
  }
  res.json({ status: 200 });
});

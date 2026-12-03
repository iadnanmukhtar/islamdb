import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { HttpError, pool, rows } from "../../db.js";
import { shared } from "../../shared.js";

const google = shared("./lib/GoogleAuth");
const local = shared("./lib/LocalAuth");
const prefix = "islamdb1.";
const digest = (token: string) => createHash("sha256").update(token).digest();
let ready: Promise<unknown> | undefined;
function prepare() {
  return ready ??= pool.query(`CREATE TABLE IF NOT EXISTS islamdb_account_sessions (
    token_hash BINARY(32) PRIMARY KEY, profile TEXT NOT NULL
  ) ENGINE=InnoDB`).catch(error => { ready = undefined; throw error; });
}

async function sessionUser(token: string) {
  await prepare();
  const [row] = await rows("SELECT profile FROM islamdb_account_sessions WHERE token_hash=UNHEX(?)",
    [digest(token).toString("hex")]);
  if (!row) return null;
  const user = JSON.parse(row.profile);
  return { ...user, localSession: true, admin: await shared("./lib/UserSettings").isAdminUser(user.uid) };
}

// Shared domain routers use this verifier in the IslamDB API process.
const verifyOriginal = google.verifyRequest;
google.verifyRequest = function(req: express.Request, ...options: unknown[]) {
  const token = google.getBearerToken(req);
  return token?.startsWith(prefix) ? sessionUser(token) : verifyOriginal(req, ...options);
};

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

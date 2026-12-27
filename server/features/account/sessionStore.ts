import { createHash } from "node:crypto";
import { pool, rows } from "../../db.js";
import type { AccountProfile } from "./services/LocalAuth.js";
import userSettings from "./services/UserSettings.js";

export { sessionPrefix as prefix } from "../../../shared/session-recovery.js";
export const digest = (token: string) => createHash("sha256").update(token).digest();
let ready: Promise<unknown> | undefined;
export function prepare() {
  return ready ??= pool.query(`CREATE TABLE IF NOT EXISTS islamdb_account_sessions (
    token_hash BINARY(32) PRIMARY KEY, profile TEXT NOT NULL
  ) ENGINE=InnoDB`).catch(error => { ready = undefined; throw error; });
}

export async function sessionUser(token: string): Promise<AccountProfile | null> {
  await prepare();
  const [row] = await rows("SELECT profile FROM islamdb_account_sessions WHERE token_hash=UNHEX(?)",
    [digest(token).toString("hex")]);
  if (!row) return null;
  const user = JSON.parse(row.profile);
  return { ...user, localSession: true, admin: await userSettings.isAdminUser(user.uid) };
}

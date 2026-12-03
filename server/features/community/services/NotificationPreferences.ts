import crypto from "crypto";
import createError from "http-errors";
import { pool, rows } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import fs from "fs";
import path from "path";
import settings from "../../../../scripts/config.js";

// Keep the articles key for both publication types so existing opt-outs and links still apply.
const categories = {likes:'Likes', reflections:'Reflections and comments', replies:'Replies', reactions:'Reactions', articles:'Notes and articles from authors you follow'};
const keys = ['enabled', ...Object.keys(categories)];
let ready: Promise<unknown> | null;
function ensure() {
  if (!ready) ready = pool.query(fs.readFileSync(path.join(settings.root, 'server/sql/email-preferences.sql'), 'utf8')).catch(err => {ready=null;throw err;});
  return ready;
}
function emailHash(email: unknown) {
  const address = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw createError(400, 'An account email is needed to manage notifications.');
  return crypto.createHash('sha256').update(address).digest('hex');
}
function preferences(row: RowDataPacket) { return Object.fromEntries(keys.map(key => [key, Number(row[key]) === 1])); }
async function forEmail(email: unknown) {
  const hash = emailHash(email);
  await ensure();
  await pool.execute('INSERT IGNORE INTO email_preferences (email_hash,unsubscribe_token) VALUES (?,?)', [hash, crypto.randomBytes(32).toString('hex')]);
  const [row] = await rows('SELECT * FROM email_preferences WHERE email_hash=?', [hash]);
  return row;
}
async function get(user: {email?: string | null}) { return preferences(await forEmail(user.email)); }
async function save(user: {email?: string | null}, input: Record<string, unknown>) {
  if (!input || keys.some(key => typeof input[key] !== 'boolean') || Object.keys(input).some(key => !keys.includes(key))) throw createError(400, 'Choose your email preferences.');
  await forEmail(user.email);
  await pool.execute(`UPDATE email_preferences SET ${keys.map(key => key+'=?').join(',')} WHERE email_hash=?`, [...keys.map(key => input[key] ? 1 : 0), emailHash(user.email)]);
  return get(user);
}
async function tokenRow(token: string, category: string) {
  if (!/^[a-f0-9]{64}$/.test(token) || !Object.hasOwn(categories,category)) throw createError(400, 'Invalid unsubscribe link.');
  await ensure();
  const [row] = await rows('SELECT * FROM email_preferences WHERE unsubscribe_token=?', [token]);
  if (!row) throw createError(404, 'This unsubscribe link is no longer available.');
  return row;
}
async function unsubscribe(token: string, category: string) {
  await tokenRow(token, category);
  // Category is validated against the fixed allowlist above.
  await pool.execute(`UPDATE email_preferences SET ${category}=0 WHERE unsubscribe_token=?`, [token]);
}
export default {categories, keys, ensure, forEmail, get, save, tokenRow, unsubscribe};

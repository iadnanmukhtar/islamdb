import { pool } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import { photoUrl, gravatar } from "../avatarUrl.js";
import communityProfilePhoto, { type Author } from "../../community/services/CommunityProfilePhoto.js";

interface CommentAuthor {
  user_uid: string;
  user_email?: string;
  user_photo?: string;
  avatarPhoto?: string;
  avatarFallback?: string;
}
let ready: Promise<unknown> | undefined;
async function ensure() {
  if (!ready) ready = pool.execute(`CREATE TABLE IF NOT EXISTS user_profile_photos (
    user_uid VARCHAR(128) COLLATE utf8mb4_bin PRIMARY KEY,
    photo VARCHAR(2048) NULL, gravatar VARCHAR(255) NOT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`).catch(err => { ready=undefined; throw err; });
  return ready;
}
async function remember(user: {uid: string; photo?: string | null; photoURL?: string; email?: string | null}) {
  await ensure();
  const photo = photoUrl(user.photo || user.photoURL);
  const fallback = gravatar(user.email);
  await pool.execute(`INSERT INTO user_profile_photos (user_uid,photo,gravatar) VALUES (?,?,?)
    ON DUPLICATE KEY UPDATE photo=VALUES(photo),gravatar=VALUES(gravatar),updated_at=CURRENT_TIMESTAMP(3)`,[user.uid,photo,fallback]);
  return {photo:photo || fallback,avatarFallback:fallback};
}
async function seedHistorical(q: (sql: string, values: (string | null)[]) => Promise<unknown>, row: CommentAuthor, uid = row.user_uid) {
  if (!uid || uid.length > 128 || (!row.user_email && !photoUrl(row.user_photo))) return;
  await ensure();
  // Historical presentation only: never overwrite a photo refreshed at sign-in.
  await q('INSERT IGNORE INTO user_profile_photos (user_uid,photo,gravatar) VALUES (?,?,?)',
    [uid,photoUrl(row.user_photo),gravatar(row.user_email)]);
}
async function decorateRows(rows: CommentAuthor[]) {
  if (!rows.length) return;
  await ensure();
  const uids=[...new Set(rows.map(row=>row.user_uid).filter(Boolean))];
  const profiles = uids.length ? (await pool.query<RowDataPacket[]>('SELECT * FROM user_profile_photos WHERE user_uid IN (?)',[uids]))[0] : [];
  const byUid=new Map(profiles.map(row=>[row.user_uid,row]));
  for(const row of rows) {
    const profile=byUid.get(row.user_uid);
    row.avatarFallback=profile?.gravatar || gravatar(row.user_email);
    row.avatarPhoto=profile ? profile.photo || row.avatarFallback : photoUrl(row.user_photo) || row.avatarFallback;
  }
}
async function decorateAuthors(authors: Author[]) {
  if (!authors.length) return;
  await ensure();
  const handles=[...new Set(authors.map(author=>author.handle).filter(Boolean))];
  const rows=handles.length ? (await pool.query<RowDataPacket[]>(`SELECT a.handle,a.email,p.user_uid,p.photo,p.gravatar FROM community_authors a
    LEFT JOIN user_profile_photos p ON p.user_uid=a.uid WHERE a.handle IN (?)`,[handles]))[0] : [];
  const byHandle=new Map(rows.map(row=>[row.handle,row]));
  for(const author of authors) {
    const row=byHandle.get(author.handle);
    author.avatarFallback=row?.gravatar || (row?.email ? gravatar(row.email) : author.avatarFallback) || gravatar();
    author.photo=row?.user_uid ? row.photo || author.avatarFallback : photoUrl(author.photo) || author.avatarFallback;
  }
  await communityProfilePhoto.decorate(authors);
}
export default {ensure,remember,seedHistorical,decorateRows,decorateAuthors,photoUrl,gravatar};

import { reflectionTables as sources, scopeWhere, type CommunityQuery, type FeedScope, type FeedParameters } from "./activityFeed.js";
import type {RowDataPacket} from "mysql2";
interface Reflection extends RowDataPacket { user_uid: string; id: number | string; user_email?: string; user_photo?: string; avatarFallback?: string; avatarPhoto?: string }
import communityName from "./CommunityName.js";
import crypto from "crypto";
import * as cheerioModule from "cheerio";
import markdownIt from "markdown-it";
import userAvatar from "../../account/services/UserAvatar.js";
import community from "./Community.js";

const { load } = cheerioModule;
const md = markdownIt({ html: false, linkify: true, breaks: true });

// Never infer account ownership from an email address or display name.
function uidFor(row: Reflection, source: string) {
  if (row.user_uid && row.user_uid.length <= 128) return row.user_uid;
  return 'legacy-reflection:' + crypto.createHash('sha256').update(source + ':' + row.id).digest('hex');
}
async function authorFor(q: CommunityQuery, row: Reflection, source: string) {
  const uid = uidFor(row, source);
  const name = String(row.user_name || '').trim();
  await q(`INSERT INTO community_authors (uid, handle, name) VALUES (?, ?, ?)
    ON DUPLICATE KEY UPDATE uid=uid`, [uid, 'author-' + crypto.randomBytes(8).toString('hex'),
    name && !/\S+@\S+/.test(name) ? name.slice(0, 120) : 'Community member']);
  await userAvatar.seedHistorical(q, row, uid);
  const author = (await q('SELECT handle, name, custom_name FROM community_authors WHERE uid=?', [uid]))[0];
  return {handle: author.handle as string, ...author, name: communityName(author.name, author.custom_name)};
}
async function feed(q: CommunityQuery, { scope, user, author, limit, selection }: FeedScope) {
  const items = [];
  for (const source of sources) {
    if (selection && !selection[source]?.length) continue;
    const identity = `CASE WHEN c.user_uid IS NOT NULL AND CHAR_LENGTH(c.user_uid) BETWEEN 1 AND 128 THEN CONVERT(c.user_uid USING utf8mb4) COLLATE utf8mb4_bin ELSE CONCAT('legacy-reflection:', SHA2(CONCAT('${source}:', c.id), 256)) END`;
    let where = "COALESCE(c.deleted,0)=0 AND c.text IS NOT NULL AND TRIM(c.text)<>''";
    const params: FeedParameters = [];
    where += scopeWhere(scope, user, author, identity, params);
    if (selection) { where += ' AND c.id IN (?)'; params.push(selection[source]); }
    const rows = await q<Reflection>(`SELECT c.*, a.handle, a.name, a.custom_name FROM ${source} c LEFT JOIN community_authors a ON a.uid=${identity}
      WHERE ${where} ORDER BY c.createdAt DESC, c.id DESC LIMIT ?`, [...params, limit]);
    await userAvatar.decorateRows(rows);
    for (const row of rows) {
      const writer = row.handle ? { handle: row.handle, name: communityName(row.name, row.custom_name) } : await authorFor(q, row, source);
      Object.assign(writer, {photo:row.avatarPhoto,avatarFallback:row.avatarFallback});
      items.push({ id: row.id, activity: source, kind: 'comment', author: writer,
        title: source === 'blog_comments' ? 'Discussion on ' + row.post_slug : 'Reflection on ' + (row.ref_num || row.hadithId),
        excerpt: excerpt(row.text), html: community.content(row.text).html,
        activityAt: row.createdAt || new Date(0), url: sourceUrl(row, source) });
    }
  }
  return items;
}
function excerpt(text: string) { return load(md.render(text || ''), null, false).text().trim().replace(/\s+/g, ' ').slice(0, 280); }
function sourceUrl(row: Omit<RowDataPacket,"constructor">, source: string) {
      const blog = source === 'blog_comments';
      if (!blog && row.type === 'content') return '/items/' + row.hadithId + '#content-item-' + row.hadithId;
      const ref = String(row.ref_num || row.hadithId || '');
      const quran = !blog && (row.type === 'toc' || ref.startsWith('quran:'));
      const encodedRef = ref.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/%3A/gi, ':');
      const target = blog ? '/blog/' + encodeURIComponent(row.post_slug) : (quran && row.type !== 'toc' ? '/quran/translations/' : '/') + encodedRef;
      const anchor = blog ? '#blog-comments' : row.type === 'toc' ? '#quran-passage-comments-' + row.hadithId : '#comments';
  return target + anchor;
}
export default { feed, authorFor, excerpt, sourceUrl };

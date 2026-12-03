import { editTransaction, type EditQueries } from "../../../editTransaction.js";
import { pool } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import type { AccountProfile } from "../../account/services/LocalAuth.js";
type RecordFields = Record<string, unknown>;
interface FeedItem {id: number | string; activity: string; kind: string; title: string; status?: string; canEdit?: boolean; microinteraction?: string; hadithTitle?: string; hadithRef?: string; hadithUrl?: string}
import crypto from "crypto";
import C from "./Community.js";
import * as cheerioModule from "cheerio";

function snapshot(action: string, item: RecordFields) {
  const fields = action === 'title' ? ['title','title_en'] : ['title','title_en','chain','body','footnote','chain_en','body_en','footnote_en'];
  return fields.map(key => String(item?.[key] || '').trim());
}
function escapeMarkdown(value: unknown) { return String(value || '').replace(/[\\`*_{}\[\]<>]/g, '\\$&'); }
// Called only after an authenticated administrator successfully saves a hadith.
function entry(user: AccountProfile, action: string, after: RecordFields) {
  const values = snapshot(action, after);
  const hadithId = C.id(after.hId);
  const ref = String(after.ref || (after.book_alias && after.num ? after.book_alias+':'+after.num : ''));
  if (!/^[a-z0-9_-]+:[\w.:-]+$/i.test(ref)) throw new Error('Missing canonical hadith reference');
  const verb = action === 'title' ? 'Titled' : 'Revised';
  const title = `${verb} ${ref}`;
  const heading = after.title_en || after.title || '';
  const markdown = `${verb} [${escapeMarkdown(ref)}](/${encodeURIComponent(ref).replace(/%3A/gi,':')})` +
    (heading ? '\n\n'+escapeMarkdown(heading) : '') +
    (action === 'revise' && after.body_en ? '\n\n'+escapeMarkdown(after.body_en) : '');
  const eventKey = crypto.createHash('sha256').update(JSON.stringify([user.uid,hadithId,action,values])).digest('hex');
  return {eventKey,title,markdown};
}
async function insert(q: EditQueries["write"], user: AccountProfile, data: ReturnType<typeof entry>) {
  const {eventKey,title,markdown}=data;
  const claim = await q('INSERT IGNORE INTO community_hadith_posts (event_key) VALUES (?)',[eventKey]);
  if (!claim.affectedRows) return null;
  const saved = await q(`INSERT INTO community_posts
    (author_uid,kind,title,subtitle,markdown,status,public_title,public_subtitle,public_markdown,public_tags,published_at,created_at,updated_at,guid)
    VALUES (?,'note',?,'',?,'published',?,'',?,'',CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3),CURRENT_TIMESTAMP(3),?)`,[user.uid,title,markdown,title,markdown,crypto.randomUUID()]);
  await q("INSERT INTO community_revisions (post_id,version,title,subtitle,markdown,tags,created_at) VALUES (?,1,?,'',?,'',CURRENT_TIMESTAMP(3))",[saved.insertId,title,markdown]);
  await q('UPDATE community_hadith_posts SET post_id=? WHERE event_key=?',[saved.insertId,eventKey]);
  return saved.insertId;
}
async function publish(user: AccountProfile, action: string, before: RecordFields | null, after: RecordFields | null) {
  if (!user?.uid || !['title','revise'].includes(action) || !before || !after) return null;
  if (JSON.stringify(snapshot(action,before)) === JSON.stringify(snapshot(action,after))) return null;
  const data=entry(user,action,after);
  await C.authorFor(user);
  return editTransaction(({write}) => insert(write,user,data));
}
async function decorate(items: FeedItem[]) {
  const candidates=items.filter(item=>item.activity==='post' && item.kind==='note' && /^(Titled|Revised) /.test(item.title) && (!item.status || ['published','private'].includes(item.status)));
  if(!candidates.length)return;
  const [rows]=await pool.query<RowDataPacket[]>('SELECT p.id,p.public_markdown FROM community_hadith_posts e JOIN community_posts p ON p.id=e.post_id WHERE p.id IN (?) AND p.status IN (\'published\',\'private\')',[candidates.map(item=>item.id)]);
  const byId=new Map(rows.map(row=>[String(row.id),row]));
  for(const item of candidates){
    const row=byId.get(String(item.id));if(!row)continue;
    const $=cheerioModule.load(C.content(row.public_markdown).html);
    const paragraphs=$('p'),source=paragraphs.first().find('a').first();
    const title=paragraphs.eq(1).text().trim() || source.text();
    if(!title || !/^\/[a-z0-9_-]+:[\w.:%-]+$/i.test(source.attr('href')||''))continue;
    item.canEdit=false;item.microinteraction=/^Revised /.test(item.title)?'revision':'title';item.hadithTitle=title;item.hadithRef=source.text();item.hadithUrl=source.attr('href');
  }
}
export default {publish,decorate};

import { articleCardStamp } from "../articleCardFields.js";
import type { RowDataPacket } from "mysql2";
import { hasDatabaseCode } from "../../../dbErrors.js";
import crypto from "crypto";
import error from "http-errors";
import communityVisibility from "./CommunityVisibility.js";
import communityFeedFilters from "./CommunityFeedFilters.js";

interface FeedOptions {
  scope: string; kind: string; user?: {uid: string} | null; author?: {uid: string} | null;
  cursor?: string; offset?: number; category: string; tag: string;
}
function scopeKey({scope,kind,user,author,category,tag}: FeedOptions) { return crypto.createHash('sha256').update(JSON.stringify([scope,kind,user?.uid || '',author?.uid||'',category||'',tag||''])).digest('hex').slice(0,24); }
function encode(row: RowDataPacket, scope: string) {return Buffer.from(JSON.stringify({v:1,t:row.cursor_time,i:String(row.id),s:scope})).toString('base64url');}
function decode(value: string, scope: string) {
  try {
    if (typeof value !== 'string' || value.length > 400 || !/^[\w-]+$/.test(value)) throw Error();
    const c=JSON.parse(Buffer.from(value,'base64url').toString());
    if(c.v!==1 || c.s!==scope || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}$/.test(c.t) || !/^[1-9]\d{0,14}$/.test(c.i))throw Error();
    if (new Date(c.t.replace(' ','T')+'Z').toISOString().slice(0,23).replace('T',' ') !== c.t) throw Error();
    return c;
  }catch(_){throw error(400,'Invalid feed cursor. Refresh the feed.');}
}
function visibility(scope: string) {
  const publicPost = scope==='mine' ? "p.status<>'deleted'" : "p.status='published'";
  const target = (alias: string) => `(( ${alias}.source='post' AND EXISTS(SELECT 1 FROM community_posts p WHERE p.id=${alias}.target_id AND p.status='published'))
    OR (${alias}.source='comment' AND EXISTS(SELECT 1 FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.id=${alias}.target_id AND c.deleted=0 AND p.status='published'))
    OR (${alias}.source='hadiths_comments' AND EXISTS(SELECT 1 FROM hadiths_comments c WHERE c.id=${alias}.target_id AND COALESCE(c.deleted,0)=0 AND TRIM(COALESCE(c.text,''))<>''))
    OR (${alias}.source='blog_comments' AND EXISTS(SELECT 1 FROM blog_comments c WHERE c.id=${alias}.target_id AND COALESCE(c.deleted,0)=0 AND TRIM(COALESCE(c.text,''))<>'')))`;
  return `((a.source='post' AND EXISTS(SELECT 1 FROM community_posts p WHERE p.id=a.source_id AND ${publicPost}))
    OR (a.source='comment' AND EXISTS(SELECT 1 FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.id=a.source_id AND c.deleted=0 AND p.status='published'))
    OR (a.source='hadiths_comments' AND EXISTS(SELECT 1 FROM hadiths_comments c WHERE c.id=a.source_id AND COALESCE(c.deleted,0)=0 AND TRIM(COALESCE(c.text,''))<>''))
    OR (a.source='blog_comments' AND EXISTS(SELECT 1 FROM blog_comments c WHERE c.id=a.source_id AND COALESCE(c.deleted,0)=0 AND TRIM(COALESCE(c.text,''))<>''))
    OR (a.source='hadith_like' AND EXISTS(SELECT 1 FROM hadiths_likes l WHERE l.id=a.source_id AND l.user_uid IS NOT NULL AND l.user_uid<>''))
    OR (a.source='like' AND EXISTS(SELECT 1 FROM community_likes l WHERE l.id=a.source_id AND ${target('l')}))
    OR (a.source='repost' AND EXISTS(SELECT 1 FROM community_reposts r WHERE r.id=a.source_id AND ${target('r')}))
    OR (a.source='hadiths_comments_like' AND EXISTS(SELECT 1 FROM hadiths_comments_votes v JOIN hadiths_comments c ON c.id=v.commentId WHERE v.id=a.source_id AND v.direction='up' AND COALESCE(c.deleted,0)=0))
    OR (a.source='blog_comments_like' AND EXISTS(SELECT 1 FROM blog_comments_votes v JOIN blog_comments c ON c.id=v.commentId WHERE v.id=a.source_id AND v.direction='up' AND COALESCE(c.deleted,0)=0)))`;
}
async function page(q: (sql: string, values?: (string | number)[]) => Promise<RowDataPacket[]>, options: FeedOptions) {
  let state: RowDataPacket[];
  try {state=await q('SELECT version FROM community_activity_state WHERE id=1');}
  catch(err){if(hasDatabaseCode(err, 'ER_NO_SUCH_TABLE'))state=[];else throw err;}
  if(state[0]?.version!==1) {
    if(options.cursor)throw error(409,'The feed changed. Refresh to continue.');
    return null;
  }
  const {scope,kind,user,author,cursor,offset=0}=options;
  const key=scopeKey(options),params: string[]=[];
  // Taxonomy filters select posts exclusively. Check publication status and
  // taxonomy on the same row without planning unrelated activity sources.
  const publicCards = scope === 'everyone' && !user && !author && !!(options.category || options.tag);
  const from = publicCards ? "community_activity a JOIN community_posts p ON a.source='post' AND p.id=a.source_id JOIN community_authors a_writer ON a_writer.uid=p.author_uid LEFT JOIN community_blog_imports l ON l.post_id=p.id" : "community_activity a";
  const where: string[] = [];
  if (options.category || options.tag) {
    const post = (scope === 'mine' ? "p.status<>'deleted'" : "p.status='published'") +
      ' AND ' + communityFeedFilters.predicate(options, scope, params);
    where.push(publicCards ? post : "a.source='post' AND EXISTS(SELECT 1 FROM community_posts p WHERE p.id=a.source_id AND " + post + ')');
  } else where.push(visibility(scope));
  where.push(communityVisibility.predicate('a.source','a.source_id','a.actor_uid',user?.uid,params));
  if(scope==='mine'){where.push('a.actor_uid=?');params.push(user!.uid);}
  if(scope==='following'){where.push('EXISTS(SELECT 1 FROM community_follows f WHERE f.author_uid=a.actor_uid AND f.follower_uid=?)');params.push(user!.uid);}
  if(author){where.push('a.actor_uid=?');params.push(author.uid);}
  if(kind==='draft')where.push(scope==='mine'?"a.source='post' AND EXISTS(SELECT 1 FROM community_posts p WHERE p.id=a.source_id AND p.status='draft')":'1=0');
  else if(kind==='hidden')where.push(scope==='mine'?"((a.source='post' AND EXISTS(SELECT 1 FROM community_posts p WHERE p.id=a.source_id AND p.status='private')) OR "+communityVisibility.hiddenPredicate('a.source','a.source_id')+")":'1=0');
  else if(kind!=='all'){where.push('a.kind=?');params.push(kind);}
  if(kind==='note')where.push("a.source='post' AND NOT EXISTS (SELECT 1 FROM community_hadith_posts hp WHERE hp.post_id=a.source_id)");
  if(cursor){const c=decode(cursor,key);where.push('(a.activity_at<? OR (a.activity_at=? AND a.id<?))');params.push(c.t,c.t,c.i);}
  // OFFSET is a bounded compatibility path for existing API clients; the UI uses cursors.
  const rows=await q(`SELECT a.id,a.source,a.source_id,a.activity_at,DATE_FORMAT(a.activity_at,'%Y-%m-%d %H:%i:%s.%f') AS raw_time
    ${publicCards ? ", " + articleCardStamp("a_writer") + " AS wallStamp" : ""} FROM ${from}
    WHERE ${where.join(' AND ')} ORDER BY a.activity_at DESC,a.id DESC LIMIT 21 OFFSET ?`,[...params,cursor?0:offset]);
  for(const row of rows)row.cursor_time=row.raw_time.slice(0,23);
  const visible=rows.slice(0,20),ids: Record<string, (string | number)[]>={};
  for(const row of visible)(ids[row.source] ||= []).push(row.source_id);
  return {rows:visible,ids,publicCards,hasMore:rows.length>20,cursor:visible.length?encode(visible[visible.length-1],key):null};
}
export default { page };

import { reflectionDetails, reflectionLink } from "./reflectionContent.js";
import {reflectionTables as sources, scopeWhere, type CommunityQuery, type Member, type FeedScope, type FeedParameters, type VoteTarget, type ActivityId} from "./activityFeed.js";
import communityName from "./CommunityName.js";
import error from "http-errors";
import community from "./Community.js";
import communityReflections from "./CommunityReflections.js";
import communityLikes from "./CommunityLikes.js";
import userAvatar from "../../account/services/UserAvatar.js";
import communityVisibility from "./CommunityVisibility.js";
import communityMedia from "./CommunityMedia.js";




function counts(item: VoteTarget) {return Object.fromEntries((['likeCount','liked','dislikeCount','disliked','repostCount','reposted','commentCount'] as const).filter(key=>item[key]!==undefined).map(key=>[key,item[key]]));}
function validate(source: string) {if(!['post','comment',...sources].includes(source)) throw error(400,'Invalid contribution.');}
async function target(q: CommunityQuery,source: string,id: ActivityId,lock=false) {
  validate(source);
  let row;
  if(sources.includes(source)) {
    const content = reflectionDetails(lock ? '' : source);
    row=(await q(`SELECT c.*${content.fields} FROM ${source} c ${content.join} WHERE c.id=? AND COALESCE(c.deleted,0)=0 AND c.text IS NOT NULL AND TRIM(c.text)<>''${lock?' FOR UPDATE':''}`,[id]))[0];
  } else if(source==='post') row=(await q(`SELECT * FROM community_posts WHERE id=? AND status='published'${lock?' FOR UPDATE':''}`,[id]))[0];
  else row=(await q(`SELECT c.* FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.id=? AND c.deleted=0 AND p.status='published'${lock?' FOR UPDATE':''}`,[id]))[0];
  if(!row) throw error(404,'This contribution is no longer public.');
  return row;
}
async function vote(user: Member,source: string,value: unknown,direction: 'up' | 'down' | null) {
  const id=community.id(value); validate(source);
  if(!['up','down',null].includes(direction)) throw error(400,'Invalid vote.');
  await community.authorFor(user);
  return community.transaction(async (q: CommunityQuery)=>{
    await target(q,source,id,true);
    await q('DELETE FROM community_dislikes WHERE source=? AND target_id=? AND user_uid=?',[source,id,user.uid]);
    await communityLikes.set(q,source,id,user,direction==='up');
    if(sources.includes(source)) {
      await q(`DELETE FROM ${source}_votes WHERE commentId=? AND user_uid=?`,[id,user.uid]);
      if(direction) await q(`INSERT INTO ${source}_votes (commentId,user_uid,direction) VALUES (?,?,?)`,[id,user.uid,direction]);
      await q(`UPDATE ${source} SET up_vote=(SELECT COUNT(*) FROM ${source}_votes WHERE commentId=? AND direction='up'),down_vote=(SELECT COUNT(*) FROM ${source}_votes WHERE commentId=? AND direction='down') WHERE id=?`,[id,id,id]);
    }
    if(direction==='down') await q('INSERT INTO community_dislikes (source,target_id,user_uid,created_at) VALUES (?,?,?,CURRENT_TIMESTAMP(3))',[source,id,user.uid]);
    const item={id,activity:source,likeSource:source,likeId:id};
    await communityLikes.decorate(q,[item],user); await decorate(q,[item],user);
    return counts(item);
  });
}
async function repost(user: Member,source: string,value: unknown,enabled: boolean) {
  validate(source); const id=community.id(value);
  if(typeof enabled!=='boolean')throw error(400,'Choose repost or undo repost.');
  await community.authorFor(user);
  return community.transaction(async (q: CommunityQuery)=>{
    await target(q,source,id,true);
    if(enabled) await q('INSERT IGNORE INTO community_reposts (source,target_id,user_uid) VALUES (?,?,?)',[source,id,user.uid]);
    else await q('DELETE FROM community_reposts WHERE source=? AND target_id=? AND user_uid=?',[source,id,user.uid]);
    const item={likeSource:source,likeId:id}; await decorate(q,[item],user); return counts(item);
  });
}
async function decorate(q: CommunityQuery,items: VoteTarget[],user?: Member | null) {
  for(const source of ['post','comment',...sources]) {
    const matching=items.filter(i=>i.likeSource===source && (!i.status||i.status==='published'));
    if(!matching.length) continue;
    const ids=[...new Set(matching.map(i=>i.likeId||i.id!))];
    const sourceVote=sources.includes(source);
    const replyTable=sourceVote?source:'community_comments', field=sourceVote?'parentId':source==='post'?'post_id':'parent_id';
    const [downs,reposts,replies] = await Promise.all([
      q(`SELECT ${sourceVote?'commentId':'target_id'} id,COUNT(DISTINCT user_uid) n,MAX(user_uid=?) chosen FROM ${sourceVote?source+'_votes':'community_dislikes'} WHERE ${sourceVote?"direction='down'":'source=?'} AND ${sourceVote?'commentId':'target_id'} IN (?) GROUP BY ${sourceVote?'commentId':'target_id'}`,[user?.uid||'',...(sourceVote?[]:[source]),ids]),
      q('SELECT target_id id,COUNT(*) n,MAX(user_uid=?) chosen FROM community_reposts WHERE source=? AND target_id IN (?) GROUP BY target_id',[user?.uid||'',source,ids]),
      q(`SELECT ${field} id,COUNT(*) n FROM ${replyTable} WHERE COALESCE(deleted,0)=0 AND ${field} IN (?) GROUP BY ${field}`,[ids]),
    ]);
    for(const item of matching) {
      const id=Number(item.likeId||item.id),down=downs.find(r=>Number(r.id)===id),repost=reposts.find(r=>Number(r.id)===id);
      Object.assign(item,{dislikeCount:Number(down?.n||0),disliked:!!down?.chosen,repostCount:Number(repost?.n||0),reposted:!!repost?.chosen,commentCount:Number(replies.find(r=>Number(r.id)===id)?.n||0)});
    }
  }
}
async function discussion(source: string,value: unknown,user: Member | null | undefined,offset=0) {
  validate(source);const id=community.id(value); offset=Number(offset);
  if(!Number.isSafeInteger(offset)||offset<0||offset>10000)throw error(400,'Invalid page.');
  await community.ensure(); const q: CommunityQuery=community.sql,root=await target(q,source,id);
  let rows;
  if(sources.includes(source)) rows=await q(`WITH RECURSIVE replies AS (
    SELECT c.*,0 AS depth FROM ${source} c WHERE parentId=?
    UNION ALL SELECT c.*,r.depth+1 FROM ${source} c JOIN replies r ON c.parentId=r.id WHERE r.depth<30
  ) SELECT * FROM replies ORDER BY createdAt,id LIMIT 51 OFFSET ?`,[id,offset]);
  else if(source==='comment') rows=await q(`WITH RECURSIVE replies AS (
    SELECT c.*,0 AS depth FROM community_comments c WHERE c.parent_id=? AND c.post_id=?
    UNION ALL SELECT c.*,r.depth+1 FROM community_comments c JOIN replies r ON c.parent_id=r.id WHERE r.depth<30 AND c.post_id=?
  ) SELECT r.*,a.handle,a.name, a.custom_name FROM replies r JOIN community_authors a ON a.uid=r.author_uid ORDER BY r.created_at,r.id LIMIT 51 OFFSET ?`,[id,root.post_id,root.post_id,offset]);
  else rows=await q('SELECT c.*,a.handle,a.name, a.custom_name FROM community_comments c JOIN community_authors a ON a.uid=c.author_uid WHERE c.post_id=? ORDER BY c.created_at,c.id LIMIT 51 OFFSET ?',[source==='post'?id:root.post_id,offset]);
  const more=rows.length>50;rows=rows.slice(0,50);
  const items=[];
  for(const row of rows) {
    const sourceRow=sources.includes(source);
    const author=sourceRow?await communityReflections.authorFor(q,{...row,id:row.id,user_uid:row.user_uid},source):{handle:row.handle,name: communityName(row.name, row.custom_name)};
    items.push({id:row.id,parentId:sourceRow?(row.parentId===id?null:row.parentId):(source==='comment' && row.parent_id===id?null:row.parent_id),deleted:!!row.deleted,
      html:row.deleted?'':community.content(sourceRow?row.text:row.markdown).html,author,activityAt:sourceRow?row.createdAt:row.created_at,
      likeSource:sourceRow?source:'comment',likeId:row.id});
  }
  await userAvatar.decorateAuthors(items.map(i=>i.author));
  await communityLikes.decorate(q,items.filter(i=>!i.deleted),user);await decorate(q,items.filter(i=>!i.deleted),user);
  return {items,hasMore:more,offset:offset+50};
}
async function reply(user: Member,source: string,value: unknown,input: {markdown?: string}) {
  validate(source); const id=community.id(value);
  if(typeof input.markdown!=='string'||!input.markdown.trim()||input.markdown.length>10000)throw error(400,'Reply must be between 1 and 10000 characters.');
  const markdown=community.content(input.markdown).markdown;
  await community.authorFor(user);
  if(!sources.includes(source)) {
    const root=await target(community.sql,source,id);
    await community.addComment(user,source==='post'?id:root.post_id,{markdown,parentId:source==='comment'?id:null});
    return {saved:true};
  }
  await community.transaction(async (q: CommunityQuery)=>{
    const root=await target(q,source,id,true);
    const fields=source==='blog_comments'?['post_slug']:['hadithId','type','ref_num'];
    await q(`INSERT INTO ${source} (${fields.join(',')},parentId,user_uid,user_provider,user_name,user_email,user_photo,text,createdAt,deleted) VALUES (${fields.map(()=>'?').join(',')},?,?,?,?,?,?,?,NOW(),0)`,[...fields.map(k=>root[k]),id,user.uid,user.provider||'google.com',user.name||'Community member',user.email||null,user.photo||null,markdown]);
  });
  return {saved:true};
}
async function feed(q: CommunityQuery,{scope,user,author,limit,selection,hiddenOnly=false}: FeedScope,kind: string) {
  if (selection && !selection.repost?.length) return [];
  const params: FeedParameters=[]; let where=' AND '+communityVisibility.predicate("'repost'",'r.id','r.user_uid',user?.uid,params);
  if(hiddenOnly)where += ' AND '+communityVisibility.hiddenPredicate("'repost'",'r.id');
  if (selection) { where += ' AND r.id IN (?)'; params.push(selection.repost); }
  where+=scopeWhere(scope,user,author,'r.user_uid',params);
  // Filter visibility before LIMIT so removed originals do not starve pagination.
  const rows=await q(`SELECT r.*,a.handle,a.name, a.custom_name FROM community_reposts r JOIN community_authors a ON a.uid=r.user_uid WHERE (
    (r.source=? AND EXISTS(SELECT 1 FROM community_posts p WHERE p.id=r.target_id AND p.status='published')) OR
    (r.source=? AND EXISTS(SELECT 1 FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.id=r.target_id AND c.deleted=0 AND p.status='published')) OR
    (r.source=? AND EXISTS(SELECT 1 FROM hadiths_comments c WHERE c.id=r.target_id AND COALESCE(c.deleted,0)=0 AND c.text IS NOT NULL AND TRIM(c.text)<>'')) OR
    (r.source=? AND EXISTS(SELECT 1 FROM blog_comments c WHERE c.id=r.target_id AND COALESCE(c.deleted,0)=0 AND c.text IS NOT NULL AND TRIM(c.text)<>''))
  ) ${where} ORDER BY r.created_at DESC,r.id DESC LIMIT ?`,['post','comment',...sources,...params,limit]);
  const items=[];
  for(const row of rows) {
    let original; try {
      const targetRow=await target(q,row.source,row.target_id);
      if(row.source==='post') original=await community.post(row.target_id);
      else if(row.source==='comment') {
        const post=await community.post(targetRow.post_id);
        const author=(await q('SELECT handle,name FROM community_authors WHERE uid=?',[targetRow.author_uid]))[0];
        original={kind:'comment',author:{handle:author.handle,name:author.name},title:post.title,html:community.content(targetRow.markdown).html,url:post.url+'#comment-'+targetRow.id};
      } else original = {
        kind: 'comment',
        author: await communityReflections.authorFor(q, {...targetRow, id: targetRow.id, user_uid: targetRow.user_uid}, row.source),
        ...reflectionLink(targetRow, row.source),
        html: community.content(targetRow.text).html
      };
    } catch(e) {if(error.isHttpError(e) && e.status===404)continue;throw e;}
    if(kind!=='all'&&original.kind!==kind)continue;
    items.push({...original,...(original.kind!=='comment'?{mediaHtml:communityMedia.extract(original.html||'')}:{}),id:row.id,activity:'repost',activityAt:row.created_at,likeSource:row.source,likeId:row.target_id,canDeleteRepost:!!user && row.user_uid===user.uid,repostedBy:{handle:row.handle,name: communityName(row.name, row.custom_name)}});
  }
  return items;
}
export default {vote,repost,decorate,discussion,reply,feed};

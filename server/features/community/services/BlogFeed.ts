import { pool } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import Media from "./CommunityMedia.js";
import socialMetadata from "../../notebook/services/ContentIdentity.js";
import blogCover from "./BlogCover.js";
import community from "./Community.js";
import communityLikes from "./CommunityLikes.js";
import communityInteractions from "./CommunityInteractions.js";

const {excerpt}=socialMetadata;
interface Article {
  postId: number | string; title: string; file?: string; subtitle?: string; category?: string; tags?: string;
  html?: string; description?: string; cover?: string; url?: string; shareUrl: string; published: Date;
  authorName?: string; author?: string; authorHandle: string; authorPhoto?: string; authorAvatarFallback?: string;
}
function item(post: Article) {
  return {id:post.postId,kind:'article',activity:'post',status:'published',title:post.title,subtitle:post.subtitle || '',category:post.category || '',tags:(post.tags || '').toLowerCase(),
    excerpt:excerpt(post.html || post.description || post.subtitle || ''),coverUrl:post.cover?.trim() || blogCover,
    mediaHtml:Media.extract(post.html || ''),url:post.url || '/blog/'+post.file,shareUrl:post.shareUrl,
    shareTitle:post.title,activityAt:post.published.toISOString(),publicationDate:post.published.toISOString().slice(0,10),
    author:{name:post.authorName || post.author || '',handle:post.authorHandle,photo:post.authorPhoto,avatarFallback:post.authorAvatarFallback},
    likeSource:post.postId?'post':null,likeId:post.postId,blogCommentSlug:post.file || null};
}

/** @param {unknown[]} ids @param {{uid:string}|null} user */
async function states(ids: (string | number)[],user: {uid: string} | null=null) {
  const C=community;
  await C.ensure();
  const [rows]=await pool.query<RowDataPacket[]>(`SELECT p.id,l.slug,
    CASE WHEN l.slug IS NOT NULL THEN (SELECT COUNT(*) FROM blog_comments c WHERE c.post_slug=l.slug AND COALESCE(c.deleted,0)=0)
    ELSE (SELECT COUNT(*) FROM community_comments c WHERE c.post_id=p.id AND c.deleted=0) END AS commentCount
    FROM community_posts p LEFT JOIN community_blog_imports l ON l.post_id=p.id
    WHERE p.id IN (?) AND p.status='published'`,[ids]);
  const commentCounts = new Map(rows.map(row => [row.id, Number(row.commentCount)]));
  const items=rows.map(row=>({id:row.id,likeId:row.id,likeSource:'post',commentCount:Number(row.commentCount)}));
  await communityLikes.decorate(C.sql,items,user);
  await communityInteractions.decorate(C.sql,items,user);
  // Imported articles keep their existing blog reflection thread.
  for (const item of items) item.commentCount=commentCounts.get(item.id)!;
  return items;
}
export default {item, states};

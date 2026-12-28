import { initialize } from "../study/studyGateway.js";
import { rows } from "../../db.js";
import { blogUrl } from "../community/articles.js";
import activitySource from "../community/services/CommunityActivitySource.js";
import communityName from "../community/services/CommunityName.js";
import postIdentity from "../community/services/CommunityPostIdentity.js";
import * as reflections from "../community/services/reflectionContent.js";
import { publicPosts, published } from "../search/sources.js";
import type { RowDataPacket } from "mysql2";

const recent = " ORDER BY updated DESC,event_id DESC LIMIT 100";
const visible = (source: string, id: string) => `NOT EXISTS (SELECT 1 FROM community_hidden_activity hv WHERE hv.source='${source}' AND hv.source_id=${id})`;

function item(row: RowDataPacket, category: string, path: string, title: string, summary = title) {
  return { path, category, title, summary, author: communityName(row.name, row.custom_name),
    published: row.published_at || row.updated, updated: row.updated as Date,
    key: category === "Article" ? path : "/feed.atom#" + category.toLowerCase() + "-" + row.source + "-" + row.event_id };
}

function postPath(row: RowDataPacket) {
  return row.slug ? blogUrl(row.slug) : postIdentity.url(row);
}

async function articles() {
  const data = await rows(`SELECT p.id,p.id event_id,p.guid,l.slug,a.handle,a.name,a.custom_name,
    p.public_title,p.public_subtitle,p.published_at,COALESCE(p.public_updated_at,p.published_at) updated
    FROM ${publicPosts} WHERE ${published} AND p.published_at IS NOT NULL` + recent);
  return data.map(r => item(r, "Article", postPath(r), r.public_title || "Article", r.public_subtitle || r.public_title || "Article"));
}

async function titles() {
  const data = await rows(`SELECT p.id event_id,'post' source,p.public_title,p.public_markdown,p.published_at updated,a.name,a.custom_name
    FROM community_hadith_posts hp JOIN community_posts p ON p.id=hp.post_id JOIN community_authors a ON a.uid=p.author_uid
    WHERE p.status='published' AND p.public_title LIKE 'Titled %' AND p.published_at IS NOT NULL` + recent);
  return data.map(r => {
    const ref = r.public_title.slice("Titled ".length).trim();
    const heading = reflections.excerpt(r.public_markdown.split(/\n\s*\n/).slice(1).join("\n"));
    return item(r, "Title", "/" + encodeURIComponent(ref).replace(/%3A/gi, ":"), heading ? r.public_title + " — " + heading : r.public_title, heading || r.public_title);
  });
}

async function passageFavorites() {
  const data = await rows(`SELECT l.id event_id,'hadith_like' source,l.type,l.ref_num,l.hadithId,l.createdAt updated,
    a.name,a.custom_name,${activitySource.fields()} FROM hadiths_likes l ${activitySource.joins('l')}
    LEFT JOIN community_authors a ON a.uid=CONVERT(l.user_uid USING utf8mb4) COLLATE utf8mb4_bin
    WHERE l.user_uid<>'' AND l.createdAt IS NOT NULL AND ${visible('hadith_like','l.id')}` + recent);
  return data.map(r => {
    const target = activitySource.fromRow(r);
    return item(r, "Favorite", target.url,
      "Favorited " + (target.reference || target.title), target.title);
  });
}

async function communityInteractions(target: "post" | "comment", favorite: boolean) {
  const comment = target === "comment";
  const event = favorite ? "v" : "c";
  const data = await rows(`SELECT p.id,p.guid,l.slug,a.handle,actor.name,actor.custom_name,p.public_title,
    ${comment ? "c.id comment_id,c.markdown," : ""} ${event}.id event_id,${event}.created_at updated,
    '${favorite ? "like" : "comment"}' source FROM ${publicPosts}
    ${comment ? "JOIN community_comments c ON c.post_id=p.id AND c.deleted=0" : ""}
    ${favorite ? "JOIN community_likes v ON v.source=? AND v.target_id=" + (comment ? "c.id" : "p.id") : ""}
    JOIN community_authors actor ON actor.uid=${favorite ? "v.user_uid" : "c.author_uid"}
    WHERE p.status='published' ${favorite ? "AND " + visible("like","v.id") : ""}` + recent, favorite ? [target] : []);
  return data.map(r => item(r, favorite ? "Favorite" : "Comment",
    comment ? postIdentity.url(r) + "#comment-" + r.comment_id : postPath(r),
    (favorite ? (comment ? "Favorited comment on " : "Favorited ") : "Comment on ") + (r.public_title || "Community post"),
    comment ? reflections.excerpt(r.markdown) : r.public_title || "Community post"));
}

async function sourceComments(source: "hadiths_comments" | "blog_comments", favorite: boolean) {
  const blog = source === "blog_comments";
  const metadata = reflections.reflectionSource(source);
  const actor = favorite ? "v.user_uid" : "c.user_uid";
  const data = await rows(`SELECT c.id,${blog ? "c.post_slug" : "c.type,c.ref_num,c.hadithId"},c.text,
    '${source}' source,${favorite ? "v.id" : "c.id"} event_id,${favorite ? "l.created_at" : "c.createdAt"} updated,
    a.name,a.custom_name${metadata.fields} FROM ${source} c ${metadata.join}
    ${blog ? "JOIN community_blog_imports b ON b.slug=c.post_slug JOIN community_posts p ON p.id=b.post_id AND p.status='published'" : ""}
    ${favorite ? `JOIN ${source}_votes v ON v.commentId=c.id AND v.direction='up'
      JOIN community_likes l ON l.source='${source}' AND l.target_id=c.id AND l.user_uid=CONVERT(v.user_uid USING utf8mb4) COLLATE utf8mb4_bin` : ""}
    LEFT JOIN community_authors a ON a.uid=CONVERT(${actor} USING utf8mb4) COLLATE utf8mb4_bin
    WHERE COALESCE(c.deleted,0)=0 AND TRIM(c.text)<>'' AND ${favorite ? visible(source+"_like","v.id") : "c.createdAt IS NOT NULL"}` + recent);
  return data.map(r => {
    const target = reflections.reflectionTarget(r, source);
    const label = target.reference || activitySource.title(r.source_title, r.source_text, "a source passage");
    return item(r, favorite ? "Favorite" : "Comment", target.url,
      (favorite ? "Favorited comment on " : "Comment on ") + label, reflections.excerpt(r.text));
  });
}

export async function publicationItems() {
  // The publication worker can run before the first reader request loads the catalog.
  await initialize();
  const groups = await Promise.all([articles(), titles(), passageFavorites(),
    communityInteractions("post", true), communityInteractions("comment", true), communityInteractions("comment", false),
    sourceComments("hadiths_comments", false), sourceComments("blog_comments", false),
    sourceComments("hadiths_comments", true), sourceComments("blog_comments", true)]);
  return groups.flat().sort((a,b) => b.updated.getTime()-a.updated.getTime() || a.key.localeCompare(b.key)).slice(0,100);
}

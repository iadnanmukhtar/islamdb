import { list, required, rows, type Page } from "../../db.js";
import { publicPosts, published, postPath } from "../search/sources.js";

export function articles(page: Page) {
  return list(
    `SELECT p.id,p.guid,p.public_title title,p.public_subtitle subtitle,p.public_category category,
    p.published_at,${postPath} url FROM ${publicPosts} WHERE ${published}
    AND (l.slug IS NOT NULL OR EXISTS (SELECT 1 FROM community_blog_posts featured WHERE featured.post_id=p.id))
    ORDER BY p.published_at DESC,p.id DESC`, [], page,
  );
}

export async function importedArticleId(slug: string) {
  const result = await rows(`SELECT p.id FROM ${publicPosts} WHERE ${published} AND l.slug=?`, [slug]);
  return required(result[0]).id;
}

export const blogUrl = (slug: string) => "/blog/" + encodeURIComponent(slug);

// Only expose an unambiguous imported asset still used in a published post.
export async function importedAttachmentPath(legacyPath: string) {
  const media = await rows(
    `SELECT DISTINCT i.media_id FROM community_blog_media_imports i WHERE i.legacy_path=? AND EXISTS (
      SELECT 1 FROM community_posts p WHERE p.author_uid=i.user_uid AND p.status='published' AND
        (p.public_cover_url=CONCAT('/community/media/',i.media_id)
          OR LOCATE(CONCAT('/community/media/',i.media_id),p.public_markdown)>0)) LIMIT 2`,
    [legacyPath]);
  return media.length === 1 ? "/api/v1/community/media/" + media[0].media_id : "";
}

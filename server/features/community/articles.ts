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

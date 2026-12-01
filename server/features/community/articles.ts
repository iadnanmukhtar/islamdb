import { list, required, type Page } from "../../db.js";
import { publicArticle } from "../../shared.js";
import { publicPosts, published, postPath } from "../search/sources.js";

export async function articles(
  slug: string | undefined,
  page: Page,
  byGuid = false,
) {
  const result = await list(
    `SELECT p.id,p.guid,p.public_title title,p.public_subtitle subtitle,p.public_category category,
    ${slug ? "p.public_markdown markdown," : ""}p.published_at,${postPath} url
    FROM ${publicPosts} WHERE ${published} AND (l.slug IS NOT NULL OR EXISTS (SELECT 1 FROM community_blog_posts featured WHERE featured.post_id=p.id)) ${slug ? (byGuid ? "AND p.guid=?" : "AND l.slug=?") : ""}
    ORDER BY p.published_at DESC,p.id DESC`,
    slug ? [slug] : [],
    page,
  );
  if (!slug) return result;
  const { markdown, ...post } = required(result.items[0]);
  return { ...post, html: publicArticle(markdown).html };
}

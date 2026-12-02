import { HttpError, list, settings } from "../../db.js";
import { shared } from "../../shared.js";
import { publicPosts, published } from "../search/sources.js";

export async function blogArchive(requestedOffset: number, user: unknown) {
  const size = Number(settings.blog?.itemsPerPage) || 5;
  const offset = Math.floor(requestedOffset / size) * size;
  const { items: records, nextOffset } = await list(
    `SELECT p.id,p.guid,p.public_title,p.public_subtitle,p.public_category,p.public_tags,
      p.public_cover_url,p.public_markdown,p.published_at,l.slug,l.attributes_json,
      a.handle,a.name,a.custom_name
     FROM ${publicPosts} JOIN community_blog_posts featured ON featured.post_id=p.id
     WHERE ${published} ORDER BY p.published_at DESC,(l.slug IS NULL),CASE WHEN l.slug IS NOT NULL THEN p.id END ASC,p.id DESC`, [], { size, offset },
  );
  if (requestedOffset && requestedOffset >= offset + records.length)
    throw new HttpError(416, "Blog page outside the archive");

  const feed = shared("./lib/BlogFeed");
  const items = records.map(row => {
    const legacy = row.attributes_json ? JSON.parse(row.attributes_json) : {};
    const shareUrl = shared("./lib/CommunityPostIdentity").url(row);
    return feed.item({
      postId: row.id, file: row.slug, shareUrl,
      url: row.slug ? shared("./lib/CommunityBlogImport").url(row.slug) : shareUrl,
      title: row.public_title, subtitle: row.public_subtitle ?? legacy.subtitle,
      category: row.public_category, tags: row.public_tags,
      cover: row.public_cover_url ?? legacy.cover,
      html: shared("./lib/Community").content(row.public_markdown || "", 280, { linkPreviews: false }).html,
      published: new Date(row.published_at), authorHandle: row.handle,
      authorName: shared("./lib/CommunityName")(row.name, row.custom_name),
    });
  });
  if (items.length) {
    const states = await feed.states(items.map(item => item.id), user);
    await shared("./lib/UserAvatar").decorateAuthors(items.map(item => item.author));
    for (const item of items) Object.assign(item, states.find((s: {id: unknown}) => String(s.id) === String(item.id)));
  }
  return { items, pageNumber: offset / size + 1, pageOffset: offset, offset: nextOffset ?? offset + items.length, hasMore: nextOffset !== null,
    previousOffset: offset ? Math.max(0, offset - size) : null };
}

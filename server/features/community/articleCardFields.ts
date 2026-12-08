// Both the writer and the live page query fingerprint exactly the public inputs
// used to render a card. Older imports can have no public_updated_at.
const featured = "EXISTS(SELECT 1 FROM community_blog_posts b WHERE b.post_id=p.id)";
export const articleCardStamp = (author: "a" | "a_writer") => `SHA2(JSON_ARRAY('wall-v1',p.id,p.guid,p.kind,p.public_title,
  SHA2(p.public_markdown,256),p.public_subtitle,p.public_tags,p.public_category,p.public_cover_url,
  p.published_at,p.public_updated_at,COALESCE(p.published_at,p.updated_at),
  ${author}.handle,${author}.name,${author}.custom_name,${featured},l.slug,SHA2(l.attributes_json,256)),256)`;
export const articleCardFields = `p.guid,p.public_tags,p.public_cover_url,p.published_at,p.public_updated_at,
  p.updated_at,l.slug,l.attributes_json,a.handle,a.name,a.custom_name,${articleCardStamp("a")} wallStamp`;
export const wallFilterFields = ["postKind", "wallTags"];
export const wallSortFields = ["wallPublished", "wallPostId"];

import { applyImportedArticle } from "../community/services/importedArticles.js";
import communityMedia from "../community/services/CommunityMedia.js";
import { articleCardFields } from "../community/articleCardFields.js";
import { feedPost } from "../community/services/Community.js";
import { toDocument } from "./searchService.js";

export function indexFields(source: string, fields: string) {
  return source === "article" ? fields + "," + articleCardFields : fields;
}

export function toIndexDocument(source: string, row: Record<string, unknown>) {
  const doc = toDocument(source, row);
  if (source !== "article") return doc;
  doc.postKind = String(row.postKind);
  doc.wallTags = [...new Set(String(row.public_tags || "").split(",")
    .map(tag => tag.trim().replace(/^#+/, "").trim().toLowerCase()).filter(Boolean))];
  if (row.postKind === "article" && row.wallStamp && String(row.original || "").trim()) {
    const published = row.published_at ?? row.updated_at;
    doc.wallPublished = published instanceof Date ? published.getTime() : Date.parse(String(published));
    doc.wallPostId = Number(row.sourceId);
    doc.wallStamp = String(row.wallStamp);
    const card = feedPost({...row, id: row.sourceId, kind: row.postKind,
      status: "published", is_blog: Number(row.isBlog) === 1, public_title: row.title,
      public_subtitle: row.subtitle, public_markdown: row.original, public_category: row.category});
    if (typeof row.slug === "string") applyImportedArticle(card, row.slug, String(row.attributes_json));
    communityMedia.limitFeedPreviews([card]);
    doc.wallCard = JSON.stringify(card);
  }
  return doc;
}

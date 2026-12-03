import { load } from "cheerio";
import contentIdentity from "../notebook/services/ContentIdentity.js";

interface PublishedPost {
  status?: string;
  author?: { name?: string; handle?: string; photo?: string; avatarFallback?: string };
  html?: string;
  coverUrl?: string;
  title?: string;
  shareTitle?: string;
  subtitle?: string;
  excerpt?: string;
}

export function postMetadata(post: PublishedPost) {
  if (post.status && post.status !== "published") return {};
  const author = post.author;
  const authorImage = author?.photo || author?.avatarFallback;
  const cover = post.coverUrl || (post.html && load(post.html)("img").first().attr("src"));
  const identityPreview = !cover && !!authorImage;
  const heading = author?.name + (author?.handle ? " (@" + author.handle + ")" : "");
  const title = post.title && !/^(post|community post)$/i.test(post.title.trim()) ? post.title : "";
  const description = post.subtitle || post.excerpt || "Reader posts, articles, and conversations about Quran and hadith.";
  return {
    title_en: identityPreview ? heading : contentIdentity.authoredTitle(post.shareTitle || post.title, author?.name),
    description_en: contentIdentity.excerpt(identityPreview ? [title, description].filter(Boolean).join(" — ") : description),
    cover: cover || authorImage || undefined,
  };
}

import { isQuranPath, siteBrand } from "../../shared/site-brand";
import { json, type Row } from "../../shared/data";
import { normalizeWallTag, wallTags } from "../community/wall-tags";
import { writePublishedContent } from "../admin/published-content-write";

export function plainReply(row: Row) {
  if (!row.html) return row.text || "";
  const template = document.createElement("template");
  template.innerHTML = row.html;
  return template.content.textContent?.trim() || "";
}

export type Conversation = {
  post: Row;
  feedPath: string;
  action: string;
  text: string;
  compact: boolean;
  source?: { path: string; label: string };
};

type HomeScope = { topic: "hadith" | "tafsir"; hadithBooks: Set<string> };

function matchesReader(path: string, scope: HomeScope) {
  if (scope.topic === "tafsir") {
    return isQuranPath(path) || path.startsWith("/tafsir/") || /^\/\d+#quran-passage-comments-\d+$/.test(path);
  }
  if (path.startsWith("/sharh/")) return true;
  // The Hadith shelves also include Sirah and History. Only match report books.
  const alias = path.match(/^\/([\w-]+)(?::[\w.-]+|\/\d[\d./]*)(?:[?#]|$)/)?.[1];
  return !!alias && scope.hadithBooks.has(alias);
}

function linkedSource(row: Row, scope: HomeScope) {
  const template = document.createElement("template");
  template.innerHTML = row.feedHtml || row.html || "";
  for (const link of template.content.querySelectorAll("a[href]")) {
    const url = URL.parse(link.getAttribute("href")!, location.origin);
    if (!url || ![location.hostname, siteBrand("/").domain, siteBrand("/quran").domain].includes(url.hostname)) continue;
    if (matchesReader(url.pathname, scope) && url.pathname.includes(":")) return url.pathname;
  }
}

async function sourceLabel(path: string, reference?: string) {
  const ayah = path.match(/(?:^|\/)quran:(\d+:\d+)/);
  if (ayah) return "Quran " + ayah[1];
  const report = path.match(/^\/([a-z][\w-]*):([\w.-]+)$/i);
  if (!report) return reference || "";
  const data = await json("/pages" + path).catch(() => null);
  return (data?.book?.shortName_en || data?.book?.name_en || report[1]) + " " + report[2];
}

function activity(row: Row, scope: HomeScope) {
  if (!row.author?.name || !row.url || row.hiddenFromOthers || row.deleted ||
      (row.status && row.status !== "published")) return;
  const post = row.activity === "post" && row.status === "published";
  const edit = post && (row.microinteraction === "revision" || row.microinteraction === "title");
  if (post && !edit) {
    if (row.kind !== "note" && row.kind !== "article") return;
    if (normalizeWallTag(row.category || "") !== scope.topic && !wallTags(row.tags).includes(scope.topic)) return;
    const text = row.title && !row.excerpt?.startsWith(row.title)
      ? [row.title, row.excerpt].filter(Boolean).join(" — ") : row.excerpt || row.title;
    if (!text) return;
    const action = row.kind === "article" ? "shared an article" : "shared a post";
    return { action, text, path: linkedSource(row, scope), compact: false };
  }

  // A reaction or reflection belongs to its actual source, even if its text
  // links to another reader. Generic Community and Blog activity has no scope.
  const url = edit ? row.hadithUrl : row.url;
  if (!url || !matchesReader(url, scope)) return;
  const path = url.split("#")[0];
  if (edit && row.hadithTitle) {
    const action = row.microinteraction === "revision" ? "revised a hadith" : "titled a hadith";
    return { action, text: row.hadithTitle, path, compact: true };
  }
  if (row.kind === "like") {
    const text = row.title?.replace(/^Liked\s+/i, "") || row.excerpt;
    if (text) return { action: likeAction(row, scope), text, path, compact: true };
  }
  if (row.kind === "comment" && row.excerpt) {
    const action = row.activity === "hadiths_comments" ? "shared a reflection" : "commented";
    return { action, text: row.excerpt, path, compact: false };
  }
}

function likeAction(row: Row, scope: HomeScope) {
  if (row.activity !== "hadith_like") return "liked a comment";
  if (/^\/(?:quran\/)?tafsir\//.test(row.url)) return "liked a tafsir";
  if (row.url.startsWith("/sharh/")) return "liked a sharḥ";
  return scope.topic === "tafsir" ? "liked a Quran passage" : "liked a hadith";
}

// The public wall is newest first. A run of revisions can fill a whole page.
// Bound the extra work and use only the wall's public pagination parameters.
export async function homeConversation(quran: boolean, shelves: Row[]): Promise<Conversation | undefined> {
  const scope: HomeScope = {
    topic: quran ? "tafsir" : "hadith",
    hadithBooks: new Set(shelves.flatMap(shelf => shelf.books || [])
      .filter(book => book.type === "hadith").map(book => book.alias)),
  };
  let feedPath = "/community/feed";
  for (let page = 0; page < 3; page++) {
    const feed = await json(feedPath);
    for (const post of feed.items) {
      const selected = activity(post, scope);
      if (!selected) continue;
      const { path, action, compact } = selected;
      const label = path ? await sourceLabel(path, post.hadithRef || post.sourceRef) : "";
      const suffix = " — " + label;
      const text = label && selected.text.endsWith(suffix)
        ? selected.text.slice(0, -suffix.length) : selected.text;
      return { post, feedPath, action, compact, text, source: path ? { path, label } : undefined };
    }
    if (!feed.hasMore || !feed.offset) break;
    const params = new URLSearchParams({ offset: String(feed.offset) });
    if (feed.cursor) params.set("cursor", feed.cursor);
    feedPath = "/community/feed?" + params;
  }
}

export function conversationActions({ post, feedPath }: Conversation) {
  const id = post.likeId || post.id;
  const target = post.likeSource + "/" + id;
  return {
    replies(offset = 0) {
      return json("/community/discussion/" + target + "?offset=" + offset);
    },
    async likes(refresh: boolean) {
      const latest = refresh && (await json(feedPath)).items.find((r: Row) =>
        r.activity === post.activity && r.id === post.id);
      const item = latest || post;
      return { liked: !!item.liked, likes: Number(item.likeCount || 0) };
    },
    async like(liked: boolean) {
      const data = await json("/community/votes/" + target, "PUT", { direction: liked ? null : "up" });
      return { liked: data.liked, likes: Number(data.likeCount) };
    },
    reply(text: string) {
      return writePublishedContent("Reflection", "/community/discussion/" + target, "POST", { markdown: text });
    },
  };
}

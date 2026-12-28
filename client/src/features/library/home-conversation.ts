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

type HomeScope = { topic: "hadith" | "tafsir"; hadithBooks: Set<string>; historyBooks: Set<string> };

function matchesReader(path: string, scope: HomeScope) {
  if (scope.topic === "tafsir") {
    return isQuranPath(path) || path.startsWith("/tafsir/") || /^\/\d+#quran-passage-comments-\d+$/.test(path);
  }
  if (path.startsWith("/sharh/")) return true;
  const alias = path.match(/^\/([\w-]+)(?::[\w.-]+|\/\d[\d./]*)(?:[?#]|$)/)?.[1];
  return !!alias && (scope.hadithBooks.has(alias) || scope.historyBooks.has(alias));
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

const sharedTopics = new Set(["aqidah", "spirituality", "topical"]);
const subjects = {
  hadith: ["hadith", "sharh", "sirah", "history", "fiqh", "hadith sciences", "weak hadith", "isnad"],
  tafsir: ["tafsir", "quran", "quranic sciences", "quranic arabic", "qiraat", "tajwid"],
};

function relevance(row: Row, scope: HomeScope) {
  const category = normalizeWallTag(row.parentCategory || row.category || "");
  const tags = wallTags(row.parentTags || row.tags);
  const topics = subjects[scope.topic];
  if (topics.includes(category) || tags.some(tag => topics.includes(tag))) return "primary";
  if (sharedTopics.has(category)) return "shared";
}

function activity(row: Row, scope: HomeScope) {
  if (!row.author?.name || !row.url || row.hiddenFromOthers || row.deleted ||
      (row.status && row.status !== "published")) return;
  const post = row.activity === "post" && row.status === "published";
  const edit = post && (row.microinteraction === "revision" || row.microinteraction === "title");
  if (row.activity === "comment" && row.excerpt && relevance(row, scope)) {
    return { action: "commented", text: row.excerpt, path: undefined, compact: false, rank: 1 };
  }
  if (post && !edit) {
    if (row.kind !== "note" && row.kind !== "article") return;
    const match = relevance(row, scope);
    const path = linkedSource(row, scope);
    if (!match && !(row.kind === "note" && path)) return;
    const text = row.title && !row.excerpt?.startsWith(row.title)
      ? [row.title, row.excerpt].filter(Boolean).join(" — ") : row.excerpt || row.title;
    if (!text) return;
    const action = row.kind === "article" ? "shared an article" : "shared a post";
    const rank = row.kind === "note" ? 0 : match === "primary" ? 2 : 4;
    return { action, text, path, compact: false, rank };
  }

  // A reaction or reflection belongs to its actual source, even if its text
  // links to another reader.
  const url = edit ? row.hadithUrl : row.url;
  if (!url || !matchesReader(url, scope)) return;
  const path = url.split("#")[0];
  if (edit && row.hadithTitle) {
    const action = row.microinteraction === "revision" ? "revised a hadith" : "titled a hadith";
    return { action, text: row.hadithTitle, path, compact: true, rank: 3 };
  }
  if (row.kind === "like") {
    const text = row.title?.replace(/^Liked\s+/i, "") || row.excerpt;
    if (text) return { action: likeAction(row, scope), text, path, compact: true, rank: 3 };
  }
  if (row.kind === "comment" && row.excerpt) {
    const action = row.activity === "hadiths_comments" ? "shared a reflection" : "commented";
    return { action, text: row.excerpt, path, compact: false, rank: 0 };
  }
}

function likeAction(row: Row, scope: HomeScope) {
  if (row.activity !== "hadith_like") return "liked a comment";
  if (/^\/(?:quran\/)?tafsir\//.test(row.url)) return "liked a tafsir";
  if (row.url.startsWith("/sharh/")) return "liked a sharḥ";
  if (scope.historyBooks.has(row.url.split(/[/:]/)[1])) return "liked a reading";
  return scope.topic === "tafsir" ? "liked a Quran passage" : "liked a hadith";
}

// The public wall is newest first. A run of revisions can fill a whole page.
// Bound the extra work and use only the wall's public pagination parameters.
export async function homeConversation(quran: boolean, shelves: Row[]): Promise<Conversation | undefined> {
  const books = shelves.flatMap(shelf => shelf.books || []);
  const scope: HomeScope = {
    topic: quran ? "tafsir" : "hadith",
    hadithBooks: new Set(books.filter(b => b.type === "hadith").map(b => b.alias)),
    historyBooks: new Set(books.filter(b => ["sirah", "history"].includes(b.type)).map(b => b.alias)),
  };
  const key = "home-activity:" + scope.topic;
  let previous = "";
  try { previous = sessionStorage.getItem(key) || ""; } catch { /* Optional storage. */ }
  const [lastAuthor, lastEdit] = previous.split("|");
  let feedPath = "/community/feed";
  let best: { item: NonNullable<ReturnType<typeof activity>>; post: Row; feedPath: string; score: number; author: string; edit: string } | undefined;
  for (let page = 0; page < 3; page++) {
    const feed = await json(feedPath).catch(error => {
      if (!best) throw error;
      return null;
    });
    if (!feed) break;
    for (const post of feed.items) {
      const item = activity(post, scope);
      if (!item) continue;
      const author = post.author.handle || post.author.name;
      const edit = post.microinteraction ? "edit" : "";
      // Keep newest-first ties. Rotate authors within a tier and give another
      // kind of activity a turn after an editorial update.
      const score = item.rank * 2 + Number(author === lastAuthor) + (edit && lastEdit ? 4 : 0);
      if (!best || score < best.score) best = { item, post, feedPath, score, author, edit };
      if (!score) break;
    }
    if (best?.score === 0 || !feed.hasMore || !feed.offset) break;
    const params = new URLSearchParams({ offset: String(feed.offset) });
    if (feed.cursor) params.set("cursor", feed.cursor);
    feedPath = "/community/feed?" + params;
  }
  if (!best) return;
  const { item, post, author, edit } = best;
  const { path, action, compact } = item;
  const label = path ? await sourceLabel(path, post.hadithRef || post.sourceRef) : "";
  const suffix = " — " + label;
  const text = label && item.text.endsWith(suffix) ? item.text.slice(0, -suffix.length) : item.text;
  try { sessionStorage.setItem(key, author + "|" + edit); } catch { /* Optional storage. */ }
  return { post, feedPath: best.feedPath, action, compact, text, source: path ? { path, label } : undefined };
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

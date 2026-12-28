import { isQuranPath, siteBrand } from "../../shared/site-brand";
import { json, type Row } from "../../shared/data";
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

function linkedSource(row: Row) {
  const template = document.createElement("template");
  template.innerHTML = row.feedHtml || row.html || "";
  for (const link of template.content.querySelectorAll("a[href]")) {
    const url = URL.parse(link.getAttribute("href")!, location.origin);
    if (!url || ![location.hostname, siteBrand("/").domain, siteBrand("/quran").domain].includes(url.hostname)) continue;
    if (/^\/(?:quran(?:\/translations\/quran)?:\d+:\d+|[a-z][\w-]*:\d+[a-z]?)$/i.test(url.pathname)) return url.pathname;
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

function activity(row: Row, quran: boolean) {
  if (!row.author?.name || !row.url || row.hiddenFromOthers || row.deleted ||
      (row.status && row.status !== "published")) return;
  const like = row.kind === "like";
  const note = row.activity === "post" && row.kind === "note" && row.status === "published";
  const comment = row.kind === "comment";
  if (!like && !note && !comment) return;
  const edit = note && (row.microinteraction === "revision" || row.microinteraction === "title");
  if (edit && (!row.hadithUrl || !row.hadithTitle)) return;
  const direct = row.hadithUrl || (!row.url.startsWith("/community/") && row.url.split("#")[0]);
  const path = direct || linkedSource(row);
  if (path && isQuranPath(path) !== quran) return;
  const action = edit ? (row.microinteraction === "revision" ? "revised a hadith" : "titled a hadith")
    : like ? likeAction(row)
    : comment ? (row.activity === "hadiths_comments" ? "shared a reflection" : "commented")
    : "shared a post";
  const text = edit ? row.hadithTitle
    : like ? row.title?.replace(/^Liked\s+/i, "") || row.excerpt
    : note && row.title && !row.excerpt?.startsWith(row.title)
      ? [row.title, row.excerpt].filter(Boolean).join(" ") : row.excerpt || row.title;
  if (text) return { post: row, action, text, path, direct, compact: edit || like };
}

function likeAction(row: Row) {
  if (row.activity !== "hadith_like") return row.likeSource === "post" ? "liked a post" : "liked a comment";
  if (row.url.startsWith("/quran/tafsir/")) return "liked a tafsir";
  if (isQuranPath(row.url)) return "liked a Quran passage";
  return /^\/[\w-]+:/.test(row.url) ? "liked a hadith" : "liked a reading";
}

// The public wall is newest first. A run of revisions can fill a whole page.
// Bound the extra work and use only the wall's public pagination parameters.
export async function homeConversation(quran: boolean): Promise<Conversation | undefined> {
  let feedPath = "/community/feed";
  for (let page = 0; page < 3; page++) {
    const feed = await json(feedPath);
    // Prefer activity on the reader itself over a general Community update.
    // Within each group retain the public wall's chronological order.
    let selected;
    for (const post of feed.items) {
      const item = activity(post, quran);
      if (!item) continue;
      if (!selected || item.direct || (!selected.path && item.path)) selected = item;
      if (item.direct) break;
    }
    if (selected) {
      const { post, path, action, compact } = selected;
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

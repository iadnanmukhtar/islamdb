import { siteBrand } from "../../shared/site-brand";
import { sunnahDay } from "../../../../shared/sunnah-day";
import { json, type Row } from "../../shared/data";
import { writePublishedContent } from "../admin/published-content-write";

// Prompts are editorial. All Arabic, author information, counts and replies come
// from the reader. A prompt uses the source's existing public reflection thread.
const questions = {
  quran: [
    ["2:152", "What helps you remember Allah during a busy day?"],
    ["94:5", "When have you noticed ease in the middle of a difficulty?"],
    ["93:11", "What blessing have you been grateful for this week?"],
    ["20:114", "What have you learned recently that changed a daily habit?", "رَّبِّ زِدْنِي عِلْمࣰا"],
    ["49:10", "What has helped you bring two people back together?", "إِنَّمَا ٱلْمُؤْمِنُونَ إِخْوَةࣱ فَأَصْلِحُوا۟ بَيْنَ أَخَوَيْكُمْ"],
    ["55:13", "Which everyday blessing did you notice today?"],
    ["103:3", "How has someone encouraged you to be patient?", "وَتَوَاصَوْا۟ بِٱلْحَقِّ وَتَوَاصَوْا۟ بِٱلصَّبْرِ"],
  ],
  bukhari: [
    ["6465", "What small good deed have you managed to keep up?", "أَدْوَمُهَا، وَإِنْ قَلَّ"],
    ["1", "What helps you renew your intention before a familiar task?", "إِنَّمَا الْأَعْمَالُ بِالنِّيَّاتِ"],
    ["6018", "When did a neighbor make you feel welcome?", "فَلاَ يُؤْذِ جَارَهُ"],
    ["10", "What helps you pause before sending a difficult message?", "الْمُسْلِمُ مَنْ سَلِمَ الْمُسْلِمُونَ مِنْ لِسَانِهِ وَيَدِهِ"],
    ["13", "What is something you wanted for yourself and helped someone else achieve?"],
    ["6412", "How do you make good use of a few free minutes?", "الصِّحَّةُ وَالْفَرَاغُ"],
    ["6114", "What helps you respond calmly when you feel angry?", "الَّذِي يَمْلِكُ نَفْسَهُ عِنْدَ الْغَضَبِ"],
  ],
};

export function plainReply(row: Row) {
  if (!row.html) return row.text || "";
  const template = document.createElement("template");
  template.innerHTML = row.html;
  return template.content.textContent?.trim() || "";
}

// Only resolve reader references. An external link with a similar path is
// not a citation, and Quran chapter/passage URLs are not individual ayat.
function linkedSource(row: Row) {
  const template = document.createElement("template");
  template.innerHTML = row.feedHtml || row.html || "";
  const links = Array.from(template.content.querySelectorAll("a[href]"), a => a.getAttribute("href"));
  for (const href of [row.url, ...links]) {
    const url = URL.parse(href, location.origin);
    if (!url || ![location.hostname, siteBrand("/").domain, siteBrand("/quran").domain].includes(url.hostname)) continue;
    const match = url.pathname.match(/^\/(?:quran\/translations\/)?(quran:\d+:\d+|[a-z][\w-]*:\d+[a-z]?)$/i);
    if (match) return match[1].toLowerCase();
  }
}

function selectPost(rows: Row[], quran: boolean, account?: Row) {
  const follows = new Set(account?.subscriptions?.map((author: Row) => author.handle));
  let best: Row | undefined, score = 0;
  for (const row of rows) {
    if (!row.url || !row.author || row.microinteraction || row.hiddenFromOthers || !row.likeSource) continue;
    const note = row.activity === "post" && row.kind === "note" && row.status === "published";
    const reflection = row.activity === "hadiths_comments" && row.kind === "comment";
    if (!note && !reflection) continue;
    const ref = linkedSource(row);
    if (ref && ref.startsWith("quran:") !== quran) continue;
    const text = note && row.title && !row.excerpt?.startsWith(row.title)
      ? [row.title, row.excerpt].filter(Boolean).join(" ") : row.excerpt || row.title;
    if (!text || (!ref && !/[?؟]/.test(text))) continue;
    const rank = (ref ? 4 : 0) + (follows.has(row.author.handle) ? 3 : 0)
      + (row.liked || row.canEdit ? 2 : 0) + (/[?؟]/.test(text) ? 2 : 0) + (row.commentCount ? 1 : 0);
    if (rank > score) {
      best = { ...row, ref, text };
      score = rank;
    }
  }
  return best;
}

type Source = { id: number; label: string; path: string; arabic: string };
export type Conversation = { text: string; path: string } & (
  { post: Row; source?: Source } | { post?: undefined; source: Source }
);

async function sourceFor(ref: string) {
  const data = await json("/pages/" + ref);
  const item = data.item || data.items?.[0];
  const number = ref.slice(ref.indexOf(":") + 1);
  if (!item?.id || String(item.num) !== number) return;
  const alias = ref.split(":")[0];
  const phrase = alias === "quran" || alias === "bukhari"
    ? questions[alias].find(([num]) => num === number)?.[2] : undefined;
  const label = alias === "quran" ? "Quran " + number
    : (data.book?.shortName_en || data.book?.name_en || alias) + " " + number;
  const body = String(item.body || "").replace(/\*/g, "");
  return { id: Number(item.id), label, path: "/" + ref, arabic: phrase && body.includes(phrase) ? phrase : body };
}

export async function homeConversation(quran: boolean, profile?: Promise<Row | null>): Promise<Conversation> {
  const [feed, account] = await Promise.all([json("/community/feed").catch(() => null), profile]);
  const post = selectPost(feed?.items || [], quran, account ?? undefined);
  if (post) {
    const source = post.ref ? await sourceFor(post.ref).catch(() => undefined) : undefined;
    return { post, text: post.text, path: post.url, source };
  }
  const alias = quran ? "quran" : "bukhari";
  const list = questions[alias];
  const [number, text] = list[sunnahDay() % list.length];
  const source = await sourceFor(alias + ":" + number);
  if (!source) throw Error("The daily question could not load.");
  return { text, path: source.path, source };
}

export function conversationActions(topic: Conversation) {
  const post = topic.post;
  const id = post ? post.likeId || post.id : topic.source.id;
  const target = post && post.likeSource + "/" + id;
  return {
    async replies(offset = 0) {
      if (post) return json("/community/discussion/" + target + "?offset=" + offset);
      const rows: Row[] = await json("/comments/" + id + "?type=hadith");
      return { items: rows.filter(row => !row.deleted).map(row => ({ ...row, author: row.user })) };
    },
    async likes(refresh: boolean) {
      if (post) {
        const latest = refresh && (await json("/community/feed")).items.find((r: Row) =>
          r.likeSource === post.likeSource && (r.likeId || r.id) === id);
        const item = latest || post;
        return { liked: !!item.liked, likes: Number(item.likeCount || 0) };
      }
      const data = await json("/likes/" + id + "?type=hadith");
      return { liked: !!data.liked, likes: Number(data.likes) };
    },
    async like(liked: boolean) {
      if (post) {
        const data = await json("/community/votes/" + target, "PUT", { direction: liked ? null : "up" });
        return { liked: data.liked, likes: Number(data.likeCount) };
      }
      return json("/likes/" + id, "POST", { type: "hadith", action: liked ? "unlike" : "like" });
    },
    reply(text: string) {
      return post
        ? writePublishedContent("Reflection", "/community/discussion/" + target, "POST", { markdown: text })
        : writePublishedContent("Comment", "/comments/" + id, "POST", { type: "hadith", text });
    },
  };
}

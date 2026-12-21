import { latestRevision, type Revision } from "./revision.js";
import tafsir from "../quran/services/Tafsir.js";
import sharh from "../sharh/services/Sharh.js";
import communitySitemap from "../community/services/CommunitySitemap.js";
import communityModule from "../community/services/Community.js";
import { rows } from "../../db.js";
import { standaloneHistoryAlias } from "../../../shared/book-path.js";
import { historyPageUrls } from "../hadith/historySequence.js";

interface FeedItem {
  status?: string;
  publicUpdatedAt?: Revision;
  activityAt?: Revision;
  publishedAt?: Revision;
  createdAt?: Revision;
}
export async function recentEntries(quranOnly: boolean) {
  // A bounded supplement to the full sitemap: discover recently corrected pages,
  // including untitled records absent from the historical catalog sitemap.
  const changes = await rows(`SELECT b.alias,b.type,h.num,h.lastfixed
    FROM hadiths h JOIN books b ON b.id=h.bookId
    WHERE ${quranOnly ? "b.alias='quran'" : "b.alias<>'quran' AND COALESCE(b.type,'hadith') IN ('hadith','sirah','history')"}
      AND h.lastfixed IS NOT NULL AND h.lastfixed <= CURRENT_TIMESTAMP()
    ORDER BY h.lastfixed DESC,h.id DESC LIMIT 1000`);
  const grouped = (row: typeof changes[number]) => row.type === "sirah" && row.alias !== standaloneHistoryAlias;
  const history = changes.some(grouped) ? await historyPageUrls() : undefined;
  const result = changes.flatMap(row => {
    const ref = `/${row.alias}:${row.num}`;
    const url = grouped(row) ? history?.get(ref) : ref;
    return url ? [{ url, modified: latestRevision([row.lastfixed]) }] : [];
  });
  if (quranOnly) {
    const passages = await tafsir.recentUpdatedPassages();
    result.push(...passages.map((passage: {path: string; lastmod: Revision}) => ({ url: passage.path, modified: latestRevision([passage.lastmod]) })));
  }
  if (!quranOnly) {
    const passages = await sharh.recentUpdatedPassages();
    result.push(...passages.map((passage: {path: string; modified: Revision}) => ({ url: passage.path, modified: latestRevision([passage.modified]) })));
    const articles = await communitySitemap.entries({ recent: true });
    result.push(...articles.map(article => ({ url: `${article.path}`, modified: article.modified })));
    const feed = await communityModule.feed({});
    result.push({ url: `/community`, modified: latestRevision((feed.items || []).filter((item: FeedItem) => !item.status || item.status === 'published')
      .flatMap((item: FeedItem) => [item.publicUpdatedAt, item.activityAt, item.publishedAt, item.createdAt])) });
    for (const item of feed.items || []) {
      if (item.activity !== 'post' || !item.url || !/^\/(?:community\/|blog\/)/.test(item.url) || (item.status && item.status !== 'published')) continue;
      result.push({ url: `${item.url}`, modified: latestRevision([item.publicUpdatedAt, item.publishedAt]) });
    }
  }
  const unique = new Map<string, (typeof result)[number]>();
  for (const entry of result) unique.set(entry.url, { ...entry, modified: latestRevision([unique.get(entry.url)?.modified, entry.modified]) });
  return [...unique.values()];
}

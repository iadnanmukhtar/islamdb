import { canonicalTocRevision } from "../../../shared/hadith-toc/revision.js";
import { textFields, sourceBookFields } from "../reader/fields.js";
import { renderHadith } from "../reader/renderedPassages.js";
import { decorateHadiths } from "../hadith/hadithNavigation.js";
import data from "../../../shared/hadith-toc/canonical.json" with { type: "json" };
import { HttpError, list, rows, type Page } from "../../db.js";
import { editionNote } from "../search/sources.js";
import { book } from "./books.js";

export const canonicalTopics = data.topics;
export const canonicalSources = Object.keys(data.sources);

export async function canonicalHeadings(alias: string) {
  const owner = await book(alias);
  if (!canonicalSources.includes(owner.alias)) throw new HttpError(404, "No canonical heading map for this book");
  return rows(
    `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.title,t.title_en,m.topic_id topic,${editionNote} editionNote
       FROM toc t JOIN books b ON b.id=t.bookId LEFT JOIN hadith_toc_canonical m ON m.toc_id=t.id WHERE t.bookId=? ORDER BY t.ordinal,t.id`,
    [owner.id],
  );
}

function projection(virtual: boolean) {
  return virtual ? {
    from: `hadiths_virtual v LEFT JOIN toc vt ON vt.id=v.tocId AND vt.bookId=v.bookId
      LEFT JOIN hadith_toc_canonical vm ON vm.toc_id=vt.id
      LEFT JOIN hadiths h ON h.id=v.hadithId
      LEFT JOIN toc st ON st.id=h.tocId AND st.bookId=h.bookId
      LEFT JOIN hadith_toc_canonical sm ON sm.toc_id=st.id`,
    topic: "COALESCE(vm.topic_id,sm.topic_id)", entry: "v", order: "v.num0,v.ordinal,v.id",
  } : {
    from: `hadiths h LEFT JOIN toc t ON t.id=h.tocId AND t.bookId=h.bookId
      LEFT JOIN hadith_toc_canonical m ON m.toc_id=t.id`,
    topic: "m.topic_id", entry: "h", order: "h.ordinal,h.id",
  };
}

// Reader controls use numeric DOM identities. Keep projected headings outside the native TOC ID space.
const readerIds = new Map(canonicalTopics.map((t, i) => [t.id, -(i + 1)]));
const parents = new Map(canonicalTopics.map(t => [t.id, t.parent]));
function ancestors(id: string) {
  const result: string[] = [];
  for (let key: string | null = id; key; key = parents.get(key) ?? null) result.push(key);
  return result;
}
const supported = (owner: Awaited<ReturnType<typeof book>>) =>
  owner.type === "hadith" && (owner.virtual || canonicalSources.includes(owner.alias));

type SourceBook = Awaited<ReturnType<typeof book>>;
export async function canonicalOutline(alias: string) {
  return sourceOutline(await book(alias));
}
async function sourceOutline(owner: SourceBook) {
  if (!supported(owner)) return {topics: []};
  const p = projection(!!owner.virtual);
  const used = await rows(`SELECT ${p.topic} topic,COUNT(*) count FROM ${p.from} WHERE ${p.entry}.bookId=? AND ${p.topic} IS NOT NULL GROUP BY topic`, [owner.id]);
  const counts = new Map<string, number>();
  for (const row of used) for (const id of ancestors(row.topic))
    counts.set(id, (counts.get(id) ?? 0) + Number(row.count));
  const counters = new Map<string | null, number>();
  const codes = new Map<string,string>();
  return {topics: canonicalTopics.flatMap(t => {
    const n = (counters.get(t.parent) ?? 0) + 1;
    counters.set(t.parent,n);
    const code = t.parent ? codes.get(t.parent) + "." + n : String(n);
    codes.set(t.id,code);
    return counts.has(t.id) ? [{...t,code,count: counts.get(t.id)!}] : [];
  })};
}

export async function canonicalChapter(alias: string, topic: string, page: Page) {
  return topicEntries(await book(alias), topic, page);
}
async function topicEntries(owner: SourceBook, topic: string, page: Page) {
  const heading = canonicalTopics.find(t => t.id === topic);
  if (!heading || !supported(owner)) throw new HttpError(404, "Unknown canonical heading");
  const ids = canonicalTopics.filter(t => ancestors(t.id).includes(topic)).map(t => t.id);
  const p = projection(!!owner.virtual);
  const result = await list(`SELECT ${textFields},h.books,h.remark,${p.topic} canonicalTopic
    ${owner.virtual ? ",v.num displayNumber,v.id virtualId,v.ref_num virtualReference,v.note,v.note_en," + sourceBookFields : ""}
    FROM ${p.from} ${owner.virtual ? "JOIN books source ON source.id=h.bookId" : ""}
    JOIN hadith_canonical_topics ct ON ct.id=${p.topic}
    WHERE ${p.entry}.bookId=? AND ct.id IN (${ids.map(() => "?").join(",")})
    ORDER BY ct.ordinal,${p.order}`, [owner.id,...ids],page);
  if (!result.items.length) throw new HttpError(page.offset ? 416 : 404, "No entries at this heading");
  await decorateHadiths(result.items);
  result.items.forEach(row => renderHadith(row));
  return {book: owner, heading, itemOrder: "canonical", ...result};
}

export async function canonicalEntries(alias: string) {
  const owner = await book(alias);
  if (!supported(owner)) throw new HttpError(404, "No canonical contents for this book");
  const p = projection(!!owner.virtual);
  const entries = await rows(`SELECT ${p.entry}.id,${p.entry}.num,${p.topic} topic FROM ${p.from} WHERE ${p.entry}.bookId=? ORDER BY ${p.order}`, [owner.id]);
  const groups = new Map<string | null, { id: number | string; num: string }[]>();
  for (const row of entries) {
    const topic: string | null = row.topic;
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic)!.push({ id: row.id, num: row.num });
  }
  return {
    alias: owner.alias,
    groups: canonicalTopics.filter(t => groups.has(t.id)).map(t => ({ topic: t.id, entries: groups.get(t.id) })),
    unmapped: groups.get(null) ?? [],
  };
}

export async function canonicalReaderHeadings(alias: string) {
  return readerHeadings(await book(alias));
}
async function readerHeadings(owner: SourceBook) {
  const {alias} = owner;
  const {topics} = await sourceOutline(owner);
  return topics.map(t => {
    const coordinates = t.code.split(".").map(Number);
    const href = "/" + encodeURIComponent(alias) + "/canonical/" + t.id;
    return {...t, topic: t.id, id: readerIds.get(t.id)!,
      level: coordinates.length, h1: coordinates[0], h2: coordinates[1], h3: coordinates[2],
      path: href, href, locationKey: "canonical-heading:" + alias + ":" + t.id};
  });
}

export async function canonicalReadingPage(alias: string, topic: string, page: Page) {
  const owner = await book(alias);
  const [result, outline] = await Promise.all([topicEntries(owner,topic,page), readerHeadings(owner)]);
  const heading = outline.find(h => h.topic === topic);
  if (!heading) throw new HttpError(404, "Unknown canonical heading");
  for (const item of result.items) item.canonicalHeadingId = readerIds.get(item.canonicalTopic);
  const trail = ancestors(topic).reverse().map(id => outline.find(h => h.topic === id)!);
  // A parent already contains all its descendants' reports. Continue at the same
  // depth to avoid replaying that material as the reader crosses headings.
  const peers = outline.filter(h => h.level === heading.level);
  const index = peers.indexOf(heading);
  function pageUrl(h: typeof heading, offset: number) {
    if (!h) return null;
    const query = new URLSearchParams();
    if (offset) query.set("o",String(offset));
    if (page.explicitLimit) query.set("limit",String(page.size));
    return h.href + (query.size ? "?" + query : "");
  }
  const back = peers[index-1], ahead = peers[index+1];
  const previous = page.offset ? pageUrl(heading,Math.max(0,page.offset-page.size))
    : back ? pageUrl(back,Math.floor((back.count-1)/page.size)*page.size) : null;
  return {...result, canonicalTocRevision, heading, chapter: trail[0], trail, contentsHref: "/" + encodeURIComponent(alias)
    + "?view=canonical&topic=" + topic, outlineBase: "/books/" + encodeURIComponent(alias) + "/canonical-toc/reader-outline",
    offset: page.offset, pageSize: page.size, previous,
    previousTitle: (page.offset ? heading : back)?.title_en,
    next: result.nextOffset == null ? pageUrl(ahead,0) : pageUrl(heading,result.nextOffset),
    nextTitle: (result.nextOffset == null ? ahead : heading)?.title_en};
}

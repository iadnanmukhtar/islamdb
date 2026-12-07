import { canonicalHadithEnabled } from "../../../scripts/config.js";
import { canonicalTocRevision } from "../../../shared/hadith-toc/revision.js";
import { indexCounts, indexHasEntries, indexOccurrences } from "./hadithIndex.js";
import { textFields, sourceBookFields } from "../reader/fields.js";
import { renderHadith } from "../reader/renderedPassages.js";
import { attachOriginalSections, decorateHadiths } from "../hadith/hadithNavigation.js";
import { canonicalTopics, canonicalSources, ancestors, projection } from "./canonicalHadithLocation.js";
export { canonicalTopics, canonicalSources };
import { HttpError, list, required, rows, type Page } from "../../db.js";
import { editionNote } from "../search/sources.js";
import { book } from "./books.js";

export async function canonicalHeadings(alias: string) {
  const owner = await book(alias);
  if (!canonicalSources.includes(owner.alias)) throw new HttpError(404, "No canonical heading map for this book");
  return rows(
    `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.title,t.title_en,m.topic_id topic,${editionNote} editionNote
       FROM toc t JOIN books b ON b.id=t.bookId LEFT JOIN hadith_toc_canonical m ON m.toc_id=t.id WHERE t.bookId=? ORDER BY t.ordinal,t.id`,
    [owner.id],
  );
}

// Reader controls use numeric DOM identities. Keep projected headings outside the native TOC ID space.
const readerIds = new Map(canonicalTopics.map((t, i) => [t.id, -(i + 1)]));
const supported = (owner: Awaited<ReturnType<typeof book>>) =>
  owner.type === "hadith" && (owner.virtual || canonicalSources.includes(owner.alias));

// Number the complete taxonomy before filtering out topics without entries.
const numberedTopics = (() => {
  const counters = new Map<string | null, number>();
  const codes = new Map<string, string>();
  return canonicalTopics.map(topic => {
    const n = (counters.get(topic.parent) ?? 0) + 1;
    counters.set(topic.parent, n);
    const code = topic.parent ? codes.get(topic.parent) + "." + n : String(n);
    codes.set(topic.id, code);
    return {topic, code};
  });
})();

const subtreeIds = (topic: string) => canonicalTopics.filter(t => ancestors(t.id).includes(topic)).map(t => t.id);

export async function indexHeadingHref(parts: string[]) {
  const code = parts.map(Number).join(".");
  const {topic} = required(numberedTopics.find(entry => entry.code === code));
  if (!await indexHasEntries(subtreeIds(topic.id))) throw new HttpError(404, "Resource not found");
  return "/index/canonical/" + topic.id;
}

type SourceBook = Awaited<ReturnType<typeof book>>;
// Only the Canonical tab needs counts for every topic. The original TOC
// needs to know whether it can offer that tab, including for virtual books.
export async function hasCanonicalContents(owner: SourceBook) {
  if (!canonicalHadithEnabled || !supported(owner)) return false;
  const p = projection(!!owner.virtual);
  const topics = canonicalTopics.map(topic => topic.id);
  const match = await rows(`SELECT 1 FROM ${p.from} WHERE ${p.entry}.bookId=?
    AND ${p.topic} IN (${topics.map(() => "?").join(",")}) LIMIT 1`, [owner.id, ...topics]);
  return match.length > 0;
}
export async function canonicalOutline(alias: string) {
  return sourceOutline(await book(alias));
}
async function sourceOutline(owner: SourceBook) {
  if (!supported(owner)) return {topics: []};
  const p = projection(!!owner.virtual);
  const used = owner.alias === "index" ? await indexCounts() : await rows(`SELECT ${p.topic} topic,COUNT(*) count FROM ${p.from} WHERE ${p.entry}.bookId=? AND ${p.topic} IS NOT NULL GROUP BY topic`, [owner.id]);
  const counts = new Map<string, number>();
  for (const row of used) for (const id of ancestors(row.topic))
    counts.set(id, (counts.get(id) ?? 0) + Number(row.count));
  return {topics: numberedTopics.flatMap(({topic: t, code}) => {
    return counts.has(t.id) ? [{...t,code,count: counts.get(t.id)!}] : [];
  })};
}

export async function canonicalChapter(alias: string, topic: string, page: Page) {
  return topicEntries(await book(alias), topic, page);
}
async function topicEntries(owner: SourceBook, topic: string, page: Page) {
  const heading = canonicalTopics.find(t => t.id === topic);
  if (!heading || !supported(owner)) throw new HttpError(404, "Unknown canonical heading");
  const ids = subtreeIds(topic);
  if (owner.alias === "index") {
    const occurrences = await indexOccurrences(ids, page);
    if (!occurrences.length) throw new HttpError(page.offset ? 416 : 404, "No entries at this heading");
    const visible = occurrences.slice(0, page.size);
    const data = await rows(`SELECT ${textFields},h.books,h.remark FROM hadiths h
      WHERE h.id IN (${visible.map(() => "?").join(",")})`, visible.map(row => row.entryId));
    const records = new Map(data.map(row => [row.id, row]));
    const items = visible.map(({bookId, alias, name, name_en, shortName, shortName_en, entryId, topic}) => {
      const row = records.get(entryId);
      if (!row) throw new HttpError(409, "Source entry changed during reading");
      row.originBook = {id:bookId, alias, name, name_en, shortName, shortName_en, virtual:0, type:"hadith"};
      row.canonicalTopic = topic;
      return row;
    });
    await decorateHadiths(items);
    items.forEach(row => renderHadith(row));
    return {book:owner, heading, itemOrder:"canonical", items, nextOffset:occurrences.length > page.size ? page.offset + page.size : null};
  }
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
  const entries = owner.alias === "index"
    ? (await indexOccurrences()).map(row => ({id: row.entryId, num: row.number, topic: row.topic, alias: row.alias}))
    : await rows(`SELECT ${p.entry}.id,${p.entry}.num,${p.topic} topic FROM ${p.from} WHERE ${p.entry}.bookId=? ORDER BY ${p.order}`, [owner.id]);
  const groups = new Map<string | null, { id: number | string; num: string }[]>();
  for (const row of entries) {
    const topic: string | null = row.topic;
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic)!.push({ id: row.id, num: row.num, ...("alias" in row ? {alias:row.alias} : {}) });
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
export function selectCanonicalHeadings(headings: Awaited<ReturnType<typeof canonicalReaderHeadings>>, chapter?: string) {
  return headings.filter(h => chapter === undefined ? h.level === 1
    : h.level > 1 && (chapter === "children" || h.h1 === Number(chapter)));
}
export async function readerHeadings(owner: SourceBook) {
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
  if (topic === "daily" || topic === "history") {
    const successors = topic === "daily" ? ["devotion"] : ["prophets", "prophet", "companions"];
    const destination = (await readerHeadings(owner)).find(h => successors.includes(h.topic));
    if (!destination) throw new HttpError(404, "No entries at this heading");
    return {canonicalHref: destination.href};
  }
  const [result, outline] = await Promise.all([topicEntries(owner,topic,page), readerHeadings(owner)]);
  const heading = outline.find(h => h.topic === topic);
  if (!heading) throw new HttpError(404, "Unknown canonical heading");
  await attachOriginalSections(result.items, owner.alias === "index" ? undefined : {alias: owner.alias, virtual: owner.virtual});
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
  return {...result, canonicalTocRevision, rail: { chapters: selectCanonicalHeadings(outline),
    sections: selectCanonicalHeadings(outline, String(heading.h1)) }, heading, chapter: trail[0], trail, contentsHref: "/" + encodeURIComponent(alias)
    + "?view=canonical&topic=" + topic, outlineBase: "/books/" + encodeURIComponent(alias) + "/canonical-toc/reader-outline",
    offset: page.offset, pageSize: page.size, previous,
    previousTitle: (page.offset ? heading : back)?.title_en,
    next: result.nextOffset == null ? pageUrl(ahead,0) : pageUrl(heading,result.nextOffset),
    nextTitle: (result.nextOffset == null ? ahead : heading)?.title_en};
}

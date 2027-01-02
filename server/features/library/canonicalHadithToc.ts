import { entryTable, placementFields, placementJoin } from "../hadith/entries.js";
import { canonicalModel } from "./canonicalModel.js";
import { attachHadithExplanations } from "../sharh/readerExplanations.js";
import { indexCounts, indexOccurrences } from "./hadithIndex.js";
import { editorialFields, editorialJoin, textFields, sourceBookFields } from "../reader/fields.js";
import { renderHadith } from "../reader/renderedPassages.js";
import { attachOriginalSections, decorateHadiths } from "../hadith/hadithNavigation.js";
import { indexCoordinates, ancestors, projection } from "./canonicalHadithLocation.js";
import { HttpError, list, rows, type Page } from "../../db.js";
import { editionNote } from "../search/sources.js";
import { cachedReader } from "../../http/readerCache.js";
import { book } from "./books.js";

export async function canonicalHeadings(alias: string) {
  const owner = await book(alias);
  if (!canonicalModel().sources.includes(owner.alias)) throw new HttpError(404, "No canonical heading map for this book");
  return rows(
    `SELECT t.id,t.level,t.h1,t.h2,t.h3,t.h4,t.title,t.title_en,m.topic_id topic,${editionNote} editionNote
       FROM toc t JOIN books b ON b.id=t.bookId LEFT JOIN hadith_canonical_assignments m ON m.toc_id=t.id WHERE t.bookId=? ORDER BY t.ordinal,t.id`,
    [owner.id],
  );
}

function bookProjection(owner: SourceBook, mode: "topics" | "reports" = "topics") {
  return projection(!!(owner.virtual || owner.mixed), mode, entryTable(owner));
}

const supported = (owner: Awaited<ReturnType<typeof book>>) =>
  owner.type === "hadith" && (owner.virtual || canonicalModel().sources.includes(owner.alias));

type SourceBook = Awaited<ReturnType<typeof book>>;
export const canonicalOutlineKey = (alias: string) => ["canonical-outline", alias];
export async function canonicalOutline(alias: string) {
  return sourceOutline(await book(alias));
}
async function sourceOutline(owner: SourceBook) {
  if (!supported(owner)) return {topics: []};
  const p = bookProjection(owner);
  const used = owner.alias === "index" ? await indexCounts() : await rows(`SELECT ${p.topic} topic,COUNT(*) count FROM ${p.from} WHERE ${p.entry}.bookId=? AND ${p.topic} IS NOT NULL GROUP BY topic`, [owner.id]);
  const counts = new Map<string, number>();
  for (const row of used) for (const id of ancestors(row.topic))
    counts.set(id, (counts.get(id) ?? 0) + Number(row.count));
  const coordinates = indexCoordinates();
  return {topics: canonicalModel().topics.flatMap(t => {
    const code = coordinates.get(t.id)!.join(".");
    return counts.has(t.id) ? [{...t,code,count: counts.get(t.id)!}] : [];
  })};
}

export async function canonicalChapter(alias: string, topic: string, page: Page) {
  return topicEntries(await book(alias), topic, page);
}
async function topicEntries(owner: SourceBook, topic: string, page: Page) {
  const heading = canonicalModel().topicsById.get(topic);
  if (!heading || !supported(owner)) throw new HttpError(404, "Unknown canonical heading");
  const ids = canonicalModel().topics.filter(t => ancestors(t.id).includes(topic)).map(t => t.id);
  if (owner.alias === "index") {
    const occurrences = await indexOccurrences(ids, page);
    if (!occurrences.length) throw new HttpError(page.offset ? 416 : 404, "No entries at this heading");
    const visible = occurrences.slice(0, page.size);
    const data = await rows(`SELECT ${textFields},h.books,h.remark,${editorialFields} FROM hadiths h ${editorialJoin}
      WHERE h.id IN (${visible.map(() => "?").join(",")})`, visible.map(row => row.entryId));
    const records = new Map(data.map(row => [row.id, row]));
    const items = visible.map(({bookId, alias, name, name_en, shortName, shortName_en, entryId, topic}) => {
      const row = records.get(entryId);
      if (!row) throw new HttpError(409, "Source entry changed during reading");
      row.originBook = {id:bookId, alias, name, name_en, shortName, shortName_en, virtual:0, type:"hadith"};
      row.canonicalTopic = topic;
      return row;
    });
    await Promise.all([decorateHadiths(items), attachHadithExplanations(items)]);
    items.forEach(row => renderHadith(row));
    return {book:owner, heading, itemOrder:"canonical", items, nextOffset:occurrences.length > page.size ? page.offset + page.size : null};
  }
  const p = bookProjection(owner,"reports");
  const result = await list(`SELECT ${textFields},h.books,h.remark,${p.topic} canonicalTopic
    ${owner.virtual || owner.mixed ? "," + placementFields(owner,"v") + "," + sourceBookFields : "," + editorialFields}
    FROM ${p.from} ${owner.virtual || owner.mixed ? "JOIN books source ON source.id=h.bookId " + placementJoin(owner,"v") : editorialJoin}
    JOIN hadith_canonical_nodes ct ON ct.id=${p.topic}
    WHERE ${p.entry}.bookId=? AND ct.id IN (${ids.map(() => "?").join(",")})
    ORDER BY ct.ordinal,${p.order}`, [owner.id,...ids],page);
  if (!result.items.length) throw new HttpError(page.offset ? 416 : 404, "No entries at this heading");
  await Promise.all([decorateHadiths(result.items), attachHadithExplanations(result.items)]);
  result.items.forEach(row => renderHadith(row));
  return {book: owner, heading, itemOrder: "canonical", ...result};
}

export async function canonicalEntries(alias: string) {
  const owner = await book(alias);
  if (!supported(owner)) throw new HttpError(404, "No canonical contents for this book");
  const p = bookProjection(owner);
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
    groups: canonicalModel().topics.filter(t => groups.has(t.id)).map(t => ({ topic: t.id, entries: groups.get(t.id) })),
    unmapped: groups.get(null) ?? [],
  };
}

export async function canonicalReaderHeadings(source: string | SourceBook) {
  return readerHeadings(typeof source === "string" ? await book(source) : source);
}
export function selectCanonicalHeadings(headings: Awaited<ReturnType<typeof canonicalReaderHeadings>>, chapter?: string) {
  return headings.filter(h => chapter === undefined ? h.level === 1
    : h.level > 1 && (chapter === "children" || h.h1 === Number(chapter)));
}
async function readerHeadings(owner: SourceBook) {
  const {alias} = owner;
  // Share the full outline with the outline endpoint across pages and menu levels.
  const {topics} = await cachedReader(canonicalOutlineKey(alias), () => sourceOutline(owner), canonicalModel().revision);
  return topics.map(t => {
    const coordinates = t.code.split(".").map(Number);
    const href = "/" + encodeURIComponent(alias) + "/canonical/" + t.id;
    return {...t, topic: t.id, id: canonicalModel().readerIds.get(t.id)!,
      level: coordinates.length, h1: coordinates[0], h2: coordinates[1], h3: coordinates[2], h4: coordinates[3],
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
  const [entries, outline] = await Promise.all([topicEntries(owner,topic,page), readerHeadings(owner)]);
  const heading = outline.find(h => h.topic === topic);
  if (!heading) throw new HttpError(404, "Unknown canonical heading");
  const result = {...entries, items: entries.items.map(item => ({...item}))};
  await attachOriginalSections(result.items, owner.alias === "index" ? undefined : {alias: owner.alias, virtual: owner.virtual});
  for (const item of result.items) item.canonicalHeadingId = canonicalModel().readerIds.get(item.canonicalTopic);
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
  return {...result, canonicalTocRevision: canonicalModel().revision, heading, chapter: trail[0], trail, contentsHref: "/" + encodeURIComponent(alias)
    + "?view=canonical&topic=" + topic, outlineBase: "/books/" + encodeURIComponent(alias) + "/canonical-toc/reader-outline",
    offset: page.offset, pageSize: page.size, previous,
    previousTitle: (page.offset ? heading : back)?.title_en,
    next: result.nextOffset == null ? pageUrl(ahead,0) : pageUrl(heading,result.nextOffset),
    nextTitle: (result.nextOffset == null ? ahead : heading)?.title_en};
}

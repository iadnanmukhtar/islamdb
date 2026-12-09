import { indexedReaderPart } from "../reader/detailIndex.js";
import { renderPassageFields } from "../reader/renderedPassages.js";
import sharhModule from "./services/Sharh.js";
import { HttpError, list, required, rows, type Page } from "../../db.js";
import { initialize } from "../study/studyGateway.js";
import { sharhJoin } from "../search/sources.js";
import { book } from "../library/books.js";
import { headingFields } from "../reader/fields.js";

export async function sharhOutline(alias: string, sourceAlias?: string) {
  await initialize();
  const works = sharhModule;
  const catalog = await works.catalog() as Record<string, any>[];
  const index = catalog.findIndex(b => b.alias === alias);
  const owner = required(catalog[index]);
  const adjacent = (offset: number) => {
    const work = catalog[index + offset];
    return work && { href: "/sharh/" + work.alias, label: work.shortName_en || work.name_en || work.alias };
  };
  const coveredBooks = await works.coveredBooks(owner) as { id: number; alias: string }[];
  const source = sourceAlias ? required(coveredBooks.find(b => b.alias === sourceAlias)) : coveredBooks[0];
  const chapters = source ? await works.sourceContents(owner, source) : [];
  return { book: owner, coveredBooks, source, chapters, previous: adjacent(-1), next: adjacent(1) };
}

export async function sharh(
  alias: string,
  parts: string[],
  page: Page,
  sourceBook?: string,
) {
  if (!parts.length) return sharhContents(alias, page, sourceBook);
  const heading = parts[0] === "heading";
  const ref = parts[0]?.match(/^([^:]+):(.+)$/);
  if (
    !(heading && parts.length === 2 && /^\d+$/.test(parts[1])) &&
    !(ref && parts.length === 1)
  )
    throw new HttpError(404, "Unknown Sharh reference");
  const reference = parts.join("/");
  const detail = await indexedReaderPart(alias, reference, "sharh",
    () => loadSharhPassage(alias, heading, heading ? [parts[1]] : [ref![1], ref![2]]),
    data => {
      const entry = data.items[0];
      const canonical = heading ? "heading/" + entry.id : entry.parentBook + ":" + entry.parentNumber;
      return data.book.alias === alias && canonical === reference;
    });
  const end = page.explicitLimit || page.offset ? page.offset + page.size : detail.items.length;
  return { ...detail, items: detail.items.slice(page.offset, end),
    nextOffset: end < detail.items.length ? end : null };
}

async function loadSharhPassage(alias: string, heading: boolean, params: string[]) {
  const owner = await book(alias, "sharh", true);
  const table = heading ? "hdith_toc_sharh" : "hdith_hadith_sharh";
  const condition = heading
    ? " AND s.id=?"
    : " AND hb.alias=? AND h.num=?";
  const items = await rows(
    `SELECT s.id,s.content_updated_at,s.ordinal,s.title,s.title_en,s.page_num,s.source_url,s.text,s.text_en,
    hb.alias parentBook,h.id parentId,${heading ? "h.id" : "COALESCE(v.tocId,h.tocId)"} tocId
    ${heading ? "" : ",h.num parentNumber"} FROM ${table} s ${sharhJoin}
    JOIN ${heading ? "toc" : "hadiths"} h ON h.id=s.${heading ? "toc" : "hadith"}_id JOIN books hb ON hb.id=h.bookId
    ${heading ? "" : "LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=s.id LEFT JOIN hadiths_virtual v ON v.id=vl.virtual_id AND v.hadithId=h.id"}
    WHERE b.id=? ${condition} ORDER BY COALESCE(s.ordinal,65535),s.id`,
    [owner.id, ...params],
  );
  const entry = required(items[0]);
  await initialize();
  const works = sharhModule;
  const kind = heading ? "heading" : "hadith";
  const parent = { id: entry.parentId, book_alias: entry.parentBook, num: entry.parentNumber };
  const [context, choices, navigation] = await Promise.all([
    indexedReaderPart("sharh-context", String(entry.tocId), "sharhContext", async () => {
      const headings = await rows(`SELECT ${headingFields}, b.alias sourceAlias,b.shortName_en sourceName
      FROM toc h JOIN toc t ON t.bookId=h.bookId AND t.h1=h.h1
        AND (t.level=1 OR (t.level=2 AND h.level>=2 AND t.h2=h.h2) OR t.id=h.id)
      JOIN books b ON b.id=t.bookId WHERE h.id=? ORDER BY t.level`, [entry.tocId]);
      for (const row of headings) renderPassageFields(row, ["intro"]);
      return headings;
    }),
    indexedReaderPart("sharh-choices:" + kind, String(parent.id), "sharhChoices",
      async () => (await works.availableBooks({owner: parent, kind})).map((b: Record<string, any>) => ({
        alias:b.alias, label:b.choiceLabel, href:b.url, author:b.author_en, authorAr:b.author, arabic:b.shortName,
      }))),
    works.readerNavigation({book: owner, owner: parent, entry, kind}),
  ]);
  for (const row of items) renderPassageFields(row, ["text"]);
  return { book: owner, items, kind, context, navigation, choices };
}

async function sharhContents(alias: string, page: Page, sourceBook?: string) {
  const owner = await book(alias, "sharh");
  await initialize();
  const covered = (await sharhModule.coveredBooks(owner)) as {
    id: number;
    alias: string;
  }[];
  const source = sourceBook
    ? required(covered.find((b) => b.alias === sourceBook))
    : covered[0];
  if (!source)
    return { book: owner, coveredBooks: [], items: [], nextOffset: null };
  const headings = await list(
    `SELECT ${headingFields} FROM toc t WHERE t.bookId=? ORDER BY t.ordinal,t.id`,
    [source.id],
    page,
  );
  const ids = headings.items.map((t) => t.id);
  if (ids.length) {
    const slots = ids.map(() => "?").join(",");
    const links = await rows(
      `SELECT s.toc_id tocId,CONCAT('/sharh/',b.alias,'/heading/',s.id) url,s.id,0 priority
      FROM hdith_toc_sharh s ${sharhJoin} WHERE b.id=? AND s.toc_id IN (${slots})
      UNION ALL SELECT COALESCE(v.tocId,h.tocId),CONCAT('/sharh/',b.alias,'/',hb.alias,':',h.num),s.id,1
      FROM hdith_hadith_sharh s ${sharhJoin} JOIN hadiths h ON h.id=s.hadith_id JOIN books hb ON hb.id=h.bookId
      LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=s.id LEFT JOIN hadiths_virtual v ON v.id=vl.virtual_id
      WHERE b.id=? AND COALESCE(v.bookId,h.bookId)=? AND COALESCE(v.tocId,h.tocId) IN (${slots})
      ORDER BY priority,id`,
      [owner.id, ...ids, owner.id, source.id, ...ids],
    );
    for (const t of headings.items)
      t.href = links.find((link) => link.tocId === t.id)?.url ?? null;
  }
  return { book: owner, coveredBooks: covered, source, ...headings };
}

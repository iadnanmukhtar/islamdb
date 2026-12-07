import { rows, type Page } from "../../db.js";

export function indexSourceRows(topics?: string[]) {
  // An original's own heading takes precedence. Where only virtual headings
  // are mapped, choose one before filtering or paginating a requested topic.
  const fields = "b.id bookId,b.ordinal bookOrdinal,b.alias,h.id entryId,h.num number,h.ordinal sourceOrdinal";
  const original = "b.virtual=0 AND b.type='hadith' AND b.hidden=0 AND b.alias<>'index'";
  const filter = (field: string) => topics ? " AND " + field + " IN (" + topics.map(() => "?").join(",") + ")" : "";
  // Start at mapped headings so the planner does not cross-join the two book catalogs.
  const direct = `SELECT STRAIGHT_JOIN ${fields},m.topic_id topic FROM hadith_toc_canonical m
    JOIN toc t ON t.id=m.toc_id JOIN hadiths h ON h.tocId=t.id AND h.bookId=t.bookId
    JOIN books b ON b.id=h.bookId WHERE ${original}${filter("m.topic_id")}`;
  const virtual = `SELECT bookId,bookOrdinal,alias,entryId,number,sourceOrdinal,topic FROM (
      SELECT STRAIGHT_JOIN ${fields},vm.topic_id topic,ROW_NUMBER() OVER (
        PARTITION BY h.id ORDER BY vb.ordinal,vb.alias,v.num0,v.ordinal,v.id
      ) preference
      FROM hadith_toc_canonical vm JOIN toc vt ON vt.id=vm.toc_id
      JOIN hadiths_virtual v ON v.tocId=vt.id AND v.bookId=vt.bookId
      JOIN books vb ON vb.id=v.bookId AND vb.virtual=1 AND vb.type='hadith' AND vb.hidden=0 AND vb.alias<>'index'
      JOIN hadiths h ON h.id=v.hadithId JOIN books b ON b.id=h.bookId
      LEFT JOIN toc t ON t.id=h.tocId AND t.bookId=h.bookId
      LEFT JOIN hadith_toc_canonical m ON m.toc_id=t.id
      WHERE ${original} AND m.toc_id IS NULL
    ) candidates WHERE preference=1${filter("topic")}`;
  return {sql: direct + " UNION ALL " + virtual, direct, virtual, args: topics ? [...topics, ...topics] : []};
}

export async function indexHasEntries(topics: string[]) {
  const {direct, virtual} = indexSourceRows(topics);
  // A single direct occurrence proves membership. Only consult the ranked
  // virtual assignments when the original headings have no matching entry.
  return (await rows(direct + " LIMIT 1", topics)).length > 0 ||
    (await rows(virtual + " LIMIT 1", topics)).length > 0;
}

export async function indexCounts() {
  const source = indexSourceRows();
  return rows(`SELECT topic,COUNT(*) count FROM (${source.sql}) s GROUP BY topic`, source.args);
}

export const indexOrder = "t.ordinal,s.bookOrdinal,s.alias,s.sourceOrdinal,s.entryId";

export async function indexOccurrences(topics?: string[], page?: Page) {
  const source = indexSourceRows(topics);
  const pagination = page ? " LIMIT " + (page.size + 1) + " OFFSET " + page.offset : "";
  return rows(`SELECT s.*,b.name,b.name_en,b.shortName,b.shortName_en FROM (${source.sql}) s JOIN hadith_canonical_topics t ON t.id=s.topic JOIN books b ON b.id=s.bookId
    ORDER BY ${indexOrder}${pagination}`, source.args);
}

import { rows, type Page } from "../../db.js";

export function indexSourceRows(topics?: string[]) {
  // Only the original collection's own mapped heading establishes membership.
  const filter = topics ? " AND m.topic_id IN (" + topics.map(() => "?").join(",") + ")" : "";
  const sql = `SELECT b.id bookId,b.ordinal bookOrdinal,b.alias,h.id entryId,h.num number,
      h.ordinal sourceOrdinal,m.topic_id topic
    FROM hadith_toc_canonical m
    JOIN toc t ON t.id=m.toc_id
    JOIN hadiths h ON h.tocId=t.id AND h.bookId=t.bookId
    JOIN books b ON b.id=h.bookId
    WHERE b.virtual=0 AND b.type='hadith' AND b.hidden=0 AND b.alias<>'index'${filter}`;
  return {sql, args: topics ?? []};
}

export async function indexCounts() {
  const source = indexSourceRows();
  return rows(`SELECT topic,COUNT(*) count FROM (${source.sql}) s GROUP BY topic`, source.args);
}

const withinHeading = "s.bookOrdinal,s.alias,s.sourceOrdinal,s.entryId";
export const indexOrder = "t.ordinal," + withinHeading;

export async function indexOccurrences(topics?: string[], page?: Page) {
  const source = indexSourceRows(topics);
  const pagination = page ? " LIMIT " + (page.size + 1) + " OFFSET " + page.offset : "";
  return rows(`SELECT s.*,b.name,b.name_en,b.shortName,b.shortName_en FROM (${source.sql}) s JOIN hadith_canonical_topics t ON t.id=s.topic JOIN books b ON b.id=s.bookId
    ORDER BY ${topics ? withinHeading : indexOrder}${pagination}`, source.args);
}

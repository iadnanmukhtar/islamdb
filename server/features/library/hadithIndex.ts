import { rows, type Page } from "../../db.js";

export function indexSourceRows(topics?: string[]) {
  // Rank before filtering so a repeated link cannot reappear in another chapter.
  const filter = topics ? " AND m.topic_id IN (" + topics.map(() => "?").join(",") + ")" : "";
  const fields = `b.id bookId,b.ordinal bookOrdinal,b.alias,h.id entryId,h.num number,
      h.ordinal sourceOrdinal,m.topic_id topic`;
  const visible = "b.virtual=0 AND b.type='hadith' AND b.hidden=0";
  const sql = `SELECT ${fields}
    FROM hadith_canonical_assignments m
    JOIN toc t ON t.id=m.toc_id
    JOIN hadiths h ON h.tocId=t.id AND h.bookId=t.bookId
    JOIN books b ON b.id=h.bookId
    WHERE ${visible} AND b.alias<>'index'${filter}
    UNION ALL
    SELECT ${fields}
    FROM (
      SELECT v.hadithId,c.topic_id,
        ROW_NUMBER() OVER (PARTITION BY v.hadithId ORDER BY a.ordinal,a.id,v.ordinal,v.id) AS occurrence
      FROM books a JOIN hadiths_virtual v ON v.bookId=a.id
      JOIN hadiths target ON target.id=v.hadithId
        AND target.bookId=JSON_EXTRACT(a.properties,'$.canonicalIndexSourceId')
      JOIN toc t ON t.id=v.tocId AND t.bookId=a.id
      JOIN hadith_canonical_assignments c ON c.toc_id=t.id
      WHERE a.type='hadith' AND a.hidden=0
    ) m JOIN hadiths h ON h.id=m.hadithId
    JOIN books b ON b.id=h.bookId
    WHERE ${visible} AND m.occurrence=1
      AND NOT EXISTS (SELECT 1 FROM toc t JOIN hadith_canonical_assignments c ON c.toc_id=t.id
        WHERE t.id=h.tocId AND t.bookId=h.bookId)${filter}`;
  return {sql, args: topics ? [...topics, ...topics] : []};
}

export async function indexCounts() {
  const source = indexSourceRows();
  return rows(`SELECT topic,COUNT(*) count FROM (${source.sql}) s GROUP BY topic`, source.args);
}

export const indexOrder = "t.ordinal,s.bookOrdinal,s.alias,s.sourceOrdinal,s.entryId";

export async function indexOccurrences(topics?: string[], page?: Page) {
  const source = indexSourceRows(topics);
  const pagination = page ? " LIMIT " + (page.size + 1) + " OFFSET " + page.offset : "";
  return rows(`SELECT s.*,b.name,b.name_en,b.shortName,b.shortName_en FROM (${source.sql}) s JOIN hadith_canonical_nodes t ON t.id=s.topic JOIN books b ON b.id=s.bookId
    ORDER BY ${indexOrder}${pagination}`, source.args);
}

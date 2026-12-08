import { indexedReaderRows } from "../../reader/detailIndex.js";
import { rows } from "../../../db.js";
import contentIdentity from "../../notebook/services/ContentIdentity.js";

const {title, activity: fromRow} = contentIdentity;
// Content and heading labels ride along with the activity query.
function fields(alias: string) {
  return `CASE ${alias}.type WHEN 'content' THEN ci.title WHEN 'toc' THEN COALESCE(NULLIF(t.title_en,''),t.title) END AS source_title,
    CASE ${alias}.type WHEN 'toc' THEN CASE WHEN COALESCE(NULLIF(t.title_en,''),NULLIF(t.title,'')) IS NULL THEN COALESCE(NULLIF(t.intro_en,''),t.intro) END
      END AS source_text,
    ci.url AS source_url`;
}
function joins(alias: string) {
  return `LEFT JOIN content_items ci ON ${alias}.type='content' AND ci.id=${alias}.hadithId
    LEFT JOIN toc t ON ${alias}.type='toc' AND t.id=${alias}.hadithId`;
}
async function reportSources(ids: string[]) {
  return indexedReaderRows("activity-source", ids, missing => rows(`SELECT h.id,
    COALESCE(NULLIF(h.title_en,''),h.title) source_title,COALESCE(NULLIF(h.body_en,''),h.body) source_text
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND h.id IN (${missing.map(() => "?")})`, missing),
    row => String(row.id));
}
async function resolve(row: {type: string; hadithId: number | string | null; ref_num?: string}) {
  // Email uses the same persisted fields as the feed, with one indexed lookup.
  if (row.type === 'content') {
    const [item] = await rows('SELECT title AS source_title,url AS source_url FROM content_items WHERE id=? LIMIT 1',[row.hadithId]);
    return fromRow({...row,...item});
  }
  const heading = row.type === 'toc';
  const [item] = heading ? await rows("SELECT COALESCE(NULLIF(title_en,''),title) AS source_title,COALESCE(NULLIF(intro_en,''),intro) AS source_text FROM toc WHERE id=? LIMIT 1", [row.hadithId]) : await reportSources([String(row.hadithId)]);
  return fromRow({...row,...item});
}
export default {resolve,reportSources,title,fields,joins,fromRow};

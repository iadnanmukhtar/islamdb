import { rows } from "../../db.js";
import { sharhJoin } from "../search/sources.js";
import { renderPassageFields } from "../reader/renderedPassages.js";

type RecordRow = Record<string, any>;
const work = "b.id sourceBookId,b.alias,b.shortName,b.shortName_en,b.authorShortName,b.authorShortName_en";
const english = "NULLIF(TRIM(s.text_en),'') IS NOT NULL";
const arabic = "NULLIF(TRIM(s.text),'') IS NOT NULL";
const readable = `(${english} OR ${arabic})`;
const preview = `${work},s.id,(${english}) hasEnglish,(${arabic}) hasArabic`;

// Keep full commentary out of chapter responses. A virtual number is not the
// reference used by the Sharḥ reader, so always link through the physical row.
export async function attachHadithExplanations(items: RecordRow[]) {
  const ids = [...new Set(items.map(item => item.id))];
  if (!ids.length) return;
  const entries = await rows(`SELECT ${preview},s.hadith_id,
    CONCAT('/sharh/',b.alias,'/',hb.alias,':',h.num) href
    FROM hdith_hadith_sharh s ${sharhJoin}
    JOIN hadiths h ON h.id=s.hadith_id JOIN books hb ON hb.id=h.bookId
    WHERE s.hadith_id IN (${ids.map(() => "?")}) AND ${readable}
    ORDER BY s.hadith_id,COALESCE(s.ordinal,65535),s.id`, ids);
  const grouped = new Map<string, RecordRow[]>();
  for (const entry of entries) {
    const key = String(entry.hadith_id);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(entry);
  }
  for (const item of items) item.explanations = grouped.get(String(item.id)) || [];
}

export async function attachHeadingExplanations(headings: RecordRow[]) {
  const ids = [...new Set(headings.map(h => h.id))];
  if (!ids.length) return;
  const entries = await rows(`SELECT ${work},b.name,b.name_en,s.toc_id,s.id,s.text,s.text_en,
    CONCAT('/sharh/',b.alias,'/heading/',s.id) href
    FROM hdith_toc_sharh s ${sharhJoin}
    WHERE s.toc_id IN (${ids.map(() => "?")}) AND ${readable}
    ORDER BY s.toc_id,s.ordinal,s.id`, ids);
  for (const entry of entries) renderPassageFields(entry, ["text"]);
  for (const h of headings) h.explanations = entries.filter(entry => entry.toc_id === h.id);
}

// One linked example per work, with its own reference. Prefer the opening
// heading when available. Never present a passage as a whole-book annotation.
export async function bookExplanations(owner: RecordRow) {
  const source = owner.virtual
    ? "JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=s.id JOIN hadiths_virtual v ON v.id=vl.virtual_id AND v.hadithId=h.id"
    : "LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=s.id" +
      (owner.mixed ? " LEFT JOIN hadiths_virtual v ON v.id=vl.virtual_id AND v.hadithId=h.id" : "");
  const ownership = owner.virtual ? "v.bookId=?" : owner.mixed ? "IF(vl.sharh_id IS NULL,h.bookId,v.bookId)=?" : "h.bookId=? AND vl.sharh_id IS NULL";
  // Probe the covering index first. Some physical books have only virtual
  // links, so there is no need to scan passage text or resolve source titles.
  const hasCandidates = owner.virtual || owner.mixed || (await rows(`SELECT 1 FROM hadiths h
    STRAIGHT_JOIN hdith_hadith_sharh s ON s.hadith_id=h.id ${source}
    WHERE ${ownership} LIMIT 1`, [owner.id])).length > 0;
  const [headings, hadiths] = await Promise.all([
    rows(`SELECT ${preview},t.title_en passageTitle,t.title passageTitleAr,
      CONCAT('/sharh/',b.alias,'/heading/',s.id) href
      FROM hdith_toc_sharh s ${sharhJoin} JOIN toc t ON t.id=s.toc_id
      WHERE t.bookId=? AND ${readable} ORDER BY t.ordinal,t.id,s.ordinal,s.id`, [owner.id]),
    !hasCandidates ? [] : rows(`SELECT ${preview},CONCAT(hb.alias,':',h.num) passageTitle,
      CONCAT('/sharh/',b.alias,'/',hb.alias,':',h.num) href
      FROM (SELECT b.id workId,MIN(s.id) sample FROM hdith_hadith_sharh s ${sharhJoin}
        JOIN hadiths h ON h.id=s.hadith_id ${source}
        WHERE ${ownership} AND ${readable}
        GROUP BY b.id) samples JOIN books b ON b.id=samples.workId
      JOIN hdith_hadith_sharh s ON s.id=samples.sample JOIN hadiths h ON h.id=s.hadith_id
      JOIN books hb ON hb.id=h.bookId ORDER BY b.ordinal,b.id`, [owner.id]),
  ]);
  const works = new Map();
  for (const entry of [...headings, ...hadiths]) if (!works.has(entry.alias)) works.set(entry.alias, entry);
  return [...works.values()];
}

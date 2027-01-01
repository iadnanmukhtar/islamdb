export const headingFields =
  "t.id,t.level,t.ordinal,t.h1,t.h2,t.h3,t.h4,t.title,t.title_en,t.intro,t.intro_en,t.start,t.end,t.count";
export const textFields =
  "h.id,h.lastfixed,h.num,h.part,h.likes,h.commented,h.numInChapter,h.h1,h.h2,h.h3,h.ordinal,h.title,h.title_en,h.chain,h.chain_en,h.body,h.body_en,h.body_indopak,h.body_warsh,h.footnote,h.footnote_en,h.gradeId,h.gradeText";
export const sourceBookFields =
  "source.alias sourceAlias,source.shortName sourceShortName,source.shortName_en sourceShortName_en";

export const commentaryFields = "c.id,c.lastmod,c.surah,c.ayahFrom,c.ayahTo,c.passageNum,c.text,c.text_en,c.text_ur,c.footnotes,c.footnotes_en,c.footnotes_ur";
// A chapter manifest can verify indexed data even when two edits share a timestamp.
export const commentaryStamp = `SHA2(JSON_ARRAY(${commentaryFields}),256)`;
export const verseFields = textFields + ",h.body_ar_alt";
export const verseStamp = `SHA2(JSON_ARRAY(${verseFields}),256)`;

export function readerProjection(fields: string, quranOnly = false) {
  return fields.split(",").map(column => (quranOnly ? `IF(b.type='quran',${column},NULL)` : column) + " AS reader_" + column.split(".")[1]).join(",");
}

// Physical editions own their annotations independently of virtual collections.
export const editorialFields = "editorial.note,editorial.note_en";
export const editorialJoin = "LEFT JOIN hadith_editorial_notes editorial ON editorial.hadith_id=h.id";

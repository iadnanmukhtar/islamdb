import { editorialJoin, commentaryFields, commentaryStamp, readerProjection, verseFields, verseStamp } from "../reader/fields.js";
// The same ownership joins are used by direct readers and the indexer.
export const sharhJoin = `JOIN hdith_sharh_sources ss ON ss.id=s.source_id
  LEFT JOIN sharh_book_mappings m ON m.source_id=ss.id
    AND m.source_title=IF(ss.source_book_id=-1,COALESCE(s.title,''),'')
  JOIN books b ON b.id=COALESCE(s.book_id,m.book_id) AND b.type='sharh'`;
export const publicPosts = `community_posts p JOIN community_authors a ON a.uid=p.author_uid
  LEFT JOIN community_blog_imports l ON l.post_id=p.id`;
export const published = "p.status='published' AND p.kind='article'";
export const authoredPost = `(p.kind='article' OR (p.kind='note' AND NOT EXISTS
  (SELECT 1 FROM community_hadith_posts hp WHERE hp.post_id=p.id)))`;
export const postPath =
  "IF(l.slug IS NOT NULL,CONCAT('/blog/',l.slug),IF(p.guid IS NOT NULL,CONCAT('/community/p/',LOWER(p.guid)),CONCAT('/community/@',a.handle,'/',p.id)))";
export const bookIntro = `t.level=2 AND t.h1=0
  AND NOT EXISTS (SELECT 1 FROM hadiths h WHERE h.tocId=t.id)
  AND NOT EXISTS (SELECT 1 FROM hadiths_virtual v WHERE v.tocId=t.id)
  AND NOT EXISTS (SELECT 1 FROM toc e JOIN hadiths h ON h.tocId=e.id WHERE e.bookId=t.bookId AND e.ordinal<t.ordinal)
  AND NOT EXISTS (SELECT 1 FROM toc e JOIN hadiths_virtual h ON h.tocId=e.id WHERE e.bookId=t.bookId AND e.ordinal<t.ordinal)`;
// An authored introduction may share chapter zero with numbered reports.
export const authoredIntroduction = `${bookIntro} AND (TRIM(COALESCE(t.intro,''))<>'' OR TRIM(COALESCE(t.intro_en,''))<>'')`;
export const readingHeading = `NOT (${authoredIntroduction})`;
// The Quran integrity scan reads every introduction together. Number that
// book once, before filtering by the IDs in an index batch. Other books use
// their own preceding articles without ranking the entire library.
const article = authoredIntroduction.replaceAll("t.", "a.");
export const articleNumber = `CASE WHEN t.bookId=0 THEN
  (SELECT numbered.n FROM (
    SELECT a.id,ROW_NUMBER() OVER (ORDER BY a.h2,a.ordinal,a.id) n
    FROM toc a WHERE a.bookId=0 AND ${article}
  ) numbered WHERE numbered.id=t.id)
  ELSE (SELECT COUNT(*) FROM toc a WHERE a.bookId=t.bookId AND ${article}
    AND (a.h2,a.ordinal,a.id)<=(t.h2,t.ordinal,t.id))
  END`;
export const tafsirSlug = "REGEXP_REPLACE(b.alias,'^((en|ar)-)?(tafsir-)?','')";
export const bookPrefix = `CASE b.type WHEN 'tafsir' THEN CONCAT('/quran/tafsir/',${tafsirSlug})
  WHEN 'trans' THEN CONCAT('/quran/',b.alias) WHEN 'sharh' THEN CONCAT('/sharh/',b.alias) ELSE CONCAT('/',b.alias) END`;
const headingPath = [1, 2, 3, 4]
  .map(
    (i) =>
      `IF(t.level>=${i},CONCAT('/',TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(t.h${i} AS CHAR)))), '')`,
  )
  .join(",");
export interface Source {
  from: string;
  id: string;
  where: string;
  fields: string;
}
function sharhSource(heading: boolean): Source {
  const owner = heading ? "toc" : "hadiths";
  const url = heading
    ? "CONCAT('/sharh/',b.alias,'/heading/',s.id)"
    : "CONCAT('/sharh/',b.alias,'/',hb.alias,':',h.num)";
  return {
    id: "s.id",
    from: `hdith_${heading ? "toc" : "hadith"}_sharh s ${sharhJoin}
    JOIN ${owner} h ON h.id=s.${heading ? "toc" : "hadith"}_id JOIN books hb ON hb.id=h.bookId`,
    where: "(COALESCE(s.text,'')<>'' OR COALESCE(s.text_en,'')<>'')",
    fields: `'sharh' corpus,b.alias book,b.ordinal bookOrdinal,${url} url,CONCAT_WS(' ',s.title,s.title_en) title,CONCAT_WS('\n',s.text,s.text_en) original`,
  };
}
export const supportedCommentary = ["c.text", "c.text_en", "c.footnotes", "c.footnotes_en"]
  .map(field => `NULLIF(TRIM(${field}), '') IS NOT NULL`)
  .join(" OR ");
// Editorial edition notes belong to the TOC row and are indexed alongside authored introductions.
export const editionNote = `JSON_EXTRACT(b.properties,CONCAT('$.tocEditionNotes."',t.id,'"'))`;
const editionNoteText = `JSON_UNQUOTE(JSON_EXTRACT(${editionNote},'$.note'))`;
const reportText = "h.chain,h.body,h.chain_en,h.body_en";
const visibleRecord = "b.hidden=0 AND b.type IN ('quran','hadith','sirah')";
export const reportBody = `CONCAT_WS('\n',${reportText})`;
export const reportNotes = `IF(b.type='hadith' AND b.hidden=0,CONCAT_WS('\n',h.footnote,h.footnote_en,
  (SELECT CONCAT_WS('\n',n.note,n.note_en) FROM hadith_editorial_notes n WHERE n.hadith_id=h.id)),'')`;
const reportOriginal = `CONCAT_WS('\n',${reportText},IF(b.hidden=0,h.footnote,NULL),IF(b.hidden=0,h.footnote_en,NULL))`;
export const reportTitle = "CONCAT_WS(' ',h.title,h.title_en,IF(b.hidden=0,b.shortName_en,NULL),IF(b.hidden=0,h.num,NULL))";

// A public compilation can be the only public location of a report (e.g. Misc).
// Keep the ordinary reader visibility predicate separate from index eligibility.
export const indexSources: Record<string, Source> = {
  record: {
    id: "h.id",
    from: "hadiths h JOIN books b ON b.id=h.bookId",
    where: `(${visibleRecord}) OR
      (b.hidden=1 AND b.type='hadith' AND EXISTS (
        SELECT 1 FROM hadiths_virtual v JOIN books vb ON vb.id=v.bookId
        WHERE v.hadithId=h.id AND vb.hidden=0))`,
    fields: `${readerProjection(verseFields, true)},IF(b.type='quran',${verseStamp},NULL) readerStamp,h.id reportId,b.type corpus,b.hidden,b.alias book,b.ordinal bookOrdinal,CONCAT('/',b.alias,':',h.num) url,${reportTitle} title,
      h.tocId passageTocId,h.num0 passageNum0,IF(b.type='hadith',${reportBody},${reportOriginal}) original,
      ${reportNotes} sourceNotes,
      IF(b.type='quran',(SELECT GROUP_CONCAT(CONCAT_WS(' ',w.lemma,w.root,w.stem) SEPARATOR ' ')
        FROM quran_corpus_words w WHERE w.surah=h.h1 AND w.ayah=h.numInChapter),'') morphology`,
  },
  studyNote: {
    id: "n.id",
    from: "quran_study_notes n",
    where: "EXISTS (SELECT 1 FROM quran_study_links l WHERE l.noteId=n.id)",
    fields: `n.dataset,n.content,n.meta,(SELECT JSON_ARRAYAGG(JSON_OBJECT('surah',l.surah,'ayah',l.ayah,
      'entryId',l.entryId,'details',l.details)) FROM quran_study_links l WHERE l.noteId=n.id) placements`,
  },
  irab: {
    id: "s.id",
    from: "quran_irab_sections s JOIN books b ON b.id=s.bookId",
    where: "b.hidden=0",
    fields: "s.surah,s.ayah,s.entryId,s.title,s.content,s.notes,b.alias book,b.ordinal bookOrdinal",
  },
  commentary: {
    id: "c.id",
    from: "hadiths_commentary c JOIN books b ON b.id=c.bookId",
    where: `b.hidden=0 AND b.alias NOT IN ('irab-daas','irab-al-quran') AND b.type IN ('tafsir','trans') AND (${supportedCommentary})`,
    fields: `${readerProjection(commentaryFields)},${commentaryStamp} readerStamp,IF(b.type='trans','translation','tafsir') corpus,b.alias book,b.ordinal bookOrdinal,
      CONCAT(${bookPrefix},'/quran:',c.surah,':',c.ayahFrom,IF(c.ayahTo>c.ayahFrom,CONCAT('-',c.ayahTo),'')) url,
      CONCAT_WS(' ',b.shortName,b.shortName_en) title,CONCAT_WS('\n',c.text,c.text_en,c.footnotes,c.footnotes_en) original`,
  },
  intro: {
    id: "t.id",
    from: `toc t JOIN books b ON b.id=t.bookId LEFT JOIN hadith_canonical_assignments m ON m.toc_id=t.id
      LEFT JOIN hadith_canonical_nodes ct ON ct.id=m.topic_id`,
    // Sharh books have their own public catalog even when hidden from the main shelf.
    where: `((b.hidden=0 AND (m.topic_id IS NOT NULL OR COALESCE(t.intro,'')<>'' OR COALESCE(t.intro_en,'')<>'' OR ${editionNoteText} IS NOT NULL))
      OR (b.type='sharh' AND ${authoredIntroduction}))`,
    fields: `IF(COALESCE(t.intro,'')='' AND COALESCE(t.intro_en,'')='', 'toc', 'intro') corpus,b.alias book,b.ordinal bookOrdinal,CONCAT(${bookPrefix},IF(${authoredIntroduction},CONCAT('/introduction/',${articleNumber}),CONCAT(IF(t.level=4,'/original',''),${headingPath}))) url,
      m.topic_id canonicalTopic,m.topic_id category,ct.title canonicalTitle,ct.title_en canonicalTitleEn,
      CONCAT_WS(' ',t.title,t.title_en) title,CONCAT_WS('\n',t.intro,t.intro_en,${editionNoteText}) original`,
  },
  sharh: sharhSource(false),
  headingSharh: sharhSource(true),
  article: {
    id: "p.id",
    from: publicPosts,
    where: `p.status='published' AND ${authoredPost}`,
    fields: `'community' corpus,'community' book,${postPath} url,
    EXISTS(SELECT 1 FROM community_blog_posts featured WHERE featured.post_id=p.id) isBlog,
    p.kind postKind,p.public_title title,p.public_subtitle subtitle,p.public_markdown original,p.public_category category`,
  },
};

// SQL hydration still addresses a specific placement, including its own TOC and notes.
export const sources: Record<string, Omit<Source, "fields"> & { fields?: string }> = {
  ...indexSources,
  record: { ...indexSources.record, from: indexSources.record.from + " " + editorialJoin, where: visibleRecord },
  virtual: {
    id: "v.id",
    from: "hadiths_virtual v JOIN hadiths h ON h.id=v.hadithId JOIN books b ON b.id=v.bookId",
    where: "b.hidden=0",
  },
};

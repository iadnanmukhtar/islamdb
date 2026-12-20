import { installTextColor } from "../../../../shared/markdown-color.js";
import type { RowDataPacket } from "mysql2";
import * as cheerioModule from "cheerio";
import markdownIt from "markdown-it";

const { load } = cheerioModule;
const md = markdownIt({ html: false, linkify: true, breaks: true }).use(installTextColor);

export function excerpt(text: string) { return load(md.render(text || ''), null, false).text().trim().replace(/\s+/g, ' ').slice(0, 280); }
export function reflectionSource(source: string) {
  return source === "hadiths_comments"
    ? { fields: ", ci.url AS source_url", join: "LEFT JOIN content_items ci ON c.type='content' AND ci.id=c.hadithId" }
    : { fields: "", join: "" };
}

export function reflectionDetails(source: string) {
  const content = reflectionSource(source);
  if (!content.join) return content;
  return {
    fields: content.fields + `, ci.title AS content_title, h.num AS report_number,
      COALESCE(NULLIF(b.shortName_en,''), b.name_en) AS book_name,
      COALESCE(NULLIF(t.title_en,''), NULLIF(t.title,''), NULLIF(h.title_en,''), h.title) AS topic`,
    join: content.join + `
      LEFT JOIN hdith_hadith_sharh hs ON ci.source_key LIKE 'sharh:%' AND hs.id=SUBSTRING_INDEX(ci.source_key,':',-1)
      LEFT JOIN hdith_toc_sharh ts ON ci.source_key LIKE 'heading-sharh:%' AND ts.id=SUBSTRING_INDEX(ci.source_key,':',-1)
      LEFT JOIN hadiths h ON h.id=hs.hadith_id
      LEFT JOIN toc t ON t.id=COALESCE(h.tocId,ts.toc_id,IF(ci.source_key LIKE 'intro:%',SUBSTRING_INDEX(ci.source_key,':',-1),NULL))
      LEFT JOIN books b ON b.id=COALESCE(h.bookId,t.bookId)`
  };
}

type ReflectionRow = Omit<RowDataPacket, "constructor">;

export function reflectionLink(row: ReflectionRow, source: string) {
  const url = sourceUrl(row, source);
  if (source === 'blog_comments') return { title: 'Discussion on ' + row.post_slug, url };
  if (row.type !== 'content') return { title: 'Reflection on ' + (row.ref_num || row.hadithId), url };
  const topic = excerpt(row.topic);
  const book = [row.book_name, row.report_number].filter(Boolean).join(' ');
  const content = excerpt(row.content_title);
  const title = topic || book || content || 'Reflection';
  const citation = [book, content].filter(value => value && value !== title).join(' · ');
  return { title, citation, url };
}

export function sourceUrl(row: ReflectionRow, source: string) {
  const blog = source === 'blog_comments';
  if (!blog && row.type === 'content') return String(row.source_url || '/items/' + row.hadithId + '#content-item-' + row.hadithId);
  const ref = String(row.ref_num || row.hadithId || '');
  const quran = !blog && (row.type === 'toc' || ref.startsWith('quran:'));
  const encodedRef = ref.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/%3A/gi, ':');
  const target = blog ? '/blog/' + encodeURIComponent(row.post_slug) : (quran && row.type !== 'toc' ? '/quran/translations/' : '/') + encodedRef;
  const anchor = blog ? '#blog-comments' : row.type === 'toc' ? '#quran-passage-comments-' + row.hadithId : '#comments';
  return target + anchor;
}

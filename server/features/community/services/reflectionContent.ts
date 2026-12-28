import ActivitySource from "./CommunityActivitySource.js";
import { installTextColor } from "../../../../shared/markdown-color.js";
import type { RowDataPacket } from "mysql2";
import * as cheerioModule from "cheerio";
import markdownIt from "markdown-it";

const { load } = cheerioModule;
const md = markdownIt({ html: false, linkify: true, breaks: true }).use(installTextColor);

export function excerpt(text: string) { return load(md.render(text || ''), null, false).text().trim().replace(/\s+/g, ' ').slice(0, 280); }
export function reflectionSource(source: string) {
  return source === "hadiths_comments"
    ? { fields: ", " + ActivitySource.fields(), join: ActivitySource.joins("c") }
    : { fields: "", join: "" };
}

export function reflectionDetails(source: string) {
  const content = reflectionSource(source);
  if (!content.join) return content;
  return {
    fields: content.fields + `, h.num AS report_number,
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

export function reflectionTarget(row: ReflectionRow, source: string) {
  if (source === 'blog_comments') {
    const slug = String(row.post_slug || '');
    return { reference: /^\d+$/.test(slug) ? 'a blog post' : slug, url: '/blog/' + encodeURIComponent(slug) + '#blog-comments' };
  }
  const { reference, url } = ActivitySource.location(row);
  const anchored = url === '/community' || url.includes('#') || row.type === 'content';
  return { reference, url: anchored ? url : url + '#comments' };
}

export function sourceUrl(row: ReflectionRow, source: string) {
  return reflectionTarget(row, source).url;
}

export function reflectionLink(row: ReflectionRow, source: string) {
  const { reference, url } = reflectionTarget(row, source);
  if (source === 'blog_comments') return { title: 'Discussion on ' + reference, url };
  if (row.type !== 'content') {
    const label = reference || ActivitySource.title(row.source_title, row.source_text);
    return { title: label ? 'Reflection on ' + label : 'Reflection', url };
  }
  const topic = excerpt(row.topic);
  const book = [row.book_name, row.report_number].filter(Boolean).join(' ');
  const content = excerpt(row.source_title || row.content_title);
  const title = topic || book || content || 'Reflection';
  const citation = [book, content].filter(value => value && value !== title).join(' · ');
  return { title, citation, url };
}

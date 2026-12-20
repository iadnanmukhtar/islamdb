import { installTextColor } from "../../../../shared/markdown-color.js";
import type { RowDataPacket } from "mysql2";
import * as cheerioModule from "cheerio";
import markdownIt from "markdown-it";

const { load } = cheerioModule;
const md = markdownIt({ html: false, linkify: true, breaks: true }).use(installTextColor);

export function excerpt(text: string) { return load(md.render(text || ''), null, false).text().trim().replace(/\s+/g, ' ').slice(0, 280); }
export function sourceUrl(row: Omit<RowDataPacket,"constructor">, source: string) {
      const blog = source === 'blog_comments';
      if (!blog && row.type === 'content') return '/items/' + row.hadithId + '#content-item-' + row.hadithId;
      const ref = String(row.ref_num || row.hadithId || '');
      const quran = !blog && (row.type === 'toc' || ref.startsWith('quran:'));
      const encodedRef = ref.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/%3A/gi, ':');
      const target = blog ? '/blog/' + encodeURIComponent(row.post_slug) : (quran && row.type !== 'toc' ? '/quran/translations/' : '/') + encodedRef;
      const anchor = blog ? '#blog-comments' : row.type === 'toc' ? '#quran-passage-comments-' + row.hadithId : '#comments';
  return target + anchor;
}

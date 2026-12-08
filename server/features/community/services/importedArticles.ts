import { pool } from "../../../db.js";
import type { RowDataPacket } from "mysql2";
import { load } from "cheerio";
import { blogUrl } from "../articles.js";
import blogCover from "./BlogCover.js";
import communityMedia from "./CommunityMedia.js";

interface FeedItem {
  id: string | number;
  kind?: string;
  activity?: string;
  title?: string;
  subtitle?: string;
  url?: string;
  publicationDate?: string;
  coverUrl?: string | null;
  mediaHtml?: string;
}

export async function decorateImportedArticles(items: FeedItem[]) {
  const ids = items.filter(i=>i.activity==='post' || !i.activity && i.kind==='article').map(i=>i.id);
  if (!ids.length) return;
  const [rows] = await pool.query<RowDataPacket[]>('SELECT post_id,slug,attributes_json FROM community_blog_imports WHERE post_id IN (?)',[ids]);
  const imports = new Map(rows.map(r=>[String(r.post_id),r]));
  for (const item of items) {
    const row=imports.get(String(item.id));
    if (!row || !(item.activity==='post' || !item.activity && item.kind==='article')) continue;
    applyImportedArticle(item, row.slug, row.attributes_json);
  }
}

export function applyImportedArticle(item: FeedItem, slug: string, attributes: string) {
  item.url=blogUrl(slug);
  const meta=JSON.parse(attributes);
  if(meta.published && Number.isFinite(+new Date(meta.published))) item.publicationDate=new Date(meta.published).toISOString().slice(0,10);
  const $=load('<div></div>',null,false), root=$('div');
  const card=$('<a class="community-link-card community-blog-preview"></a>').attr('href',item.url);
  let cover=String(item.coverUrl ?? meta.cover ?? '').trim() || blogCover;
  if (cover && !/^(?:https?:\/\/|\/(?!\/))/i.test(cover)) cover='/blog/'+cover;
  if (/^(?:https?:\/\/|\/(?!\/))/i.test(cover)) card.append($('<img>').attr({src:encodeURI(cover).replace(/%25([0-9a-f]{2})/gi,'%$1'),alt:meta.title||item.title||'',loading:'lazy'}));
  item.coverUrl=card.find('img').attr('src')||null;
  const copy=$('<span class="community-link-copy"></span>');
  copy.append($('<small></small>').text('Blog'),$('<strong></strong>').text(item.title||meta.title||''));
  if(item.subtitle)copy.append($('<span></span>').text(item.subtitle));
  card.append(copy);root.append($('<div class="community-link-preview"></div>').append(card));
  const video=communityMedia.urlFor(meta.video);
  if(video)root.append($('<div class="community-link-preview"></div>').attr('data-preview-url',video).append($('<a></a>').attr('href',video).text('Watch video')));
  root.append(item.mediaHtml||'');
  root.find('img').each((_,el)=>{const src=$(el).attr('src')||'';if(/^Attachments\//i.test(src))$(el).attr('src','/blog/'+src);});
  const seen=new Set();root.find('[data-preview-url]').each((_,el)=>{const href=$(el).attr('data-preview-url');if(seen.has(href))$(el).remove();else seen.add(href);});
  item.mediaHtml=root.html() || '';
}

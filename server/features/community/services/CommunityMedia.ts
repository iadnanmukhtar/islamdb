import type {RowDataPacket} from "mysql2";
interface MediaMetadata extends RowDataPacket {mime:string;bytes:number|string}
interface PreviewRow extends RowDataPacket, PreviewFields {updated_at:string}
import { editTransaction } from "../../../editTransaction.js";
import type { AccountProfile } from "../../account/services/LocalAuth.js";
import type { CheerioAPI } from "cheerio";
interface PageHtml { html: string; url: string }
interface PreviewFields { title?: string; description?: string; image?: string | null; imageKind?: string }
type Source = NonNullable<ReturnType<typeof sourcePreview>>;
import cryptoModule from "crypto";
import dnsModule from "dns";
import httpModule from "http";
import httpsModule from "https";
import netModule from "net";
import httpErrors from "http-errors";
import * as cheerioModule from "cheerio";
import Community from "./Community.js";
import communitySourcePreview from "./CommunitySourcePreview.js";
import sharpModule from "sharp";
import communityMediaCache from "./CommunityMediaCache.js";
import runtime from "../../../runtime.js";

const crypto=cryptoModule,dns=dnsModule.promises,http=httpModule,https=httpsModule,net=netModule;
const error=httpErrors,{load}=cheerioModule;

const MAX_IMAGE=5*1024*1024;
const sourcePreview=communitySourcePreview.preview;
function urlFor(value: unknown){
  try{const u=new URL(String(value));if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.href.length>2048||(u.port && !['80','443'].includes(u.port)))return null;const host=u.hostname.replace(/^\[|\]$/g,'');if((net.isIP(host)&&!publicAddress(host))||/(^|\.)(localhost|local|internal|home)$/i.test(host))return null;u.hash='';return u.href;}catch{return null;}
}
function publicAddress(ip: string){
  if(net.isIP(ip)===4){const [a,b,c]=ip.split('.').map(Number);return !(a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0||(b===88&&c===99)))||(a===198&&(b===18||b===19||(b===51&&c===100)))||(a===203&&b===0&&c===113));}
  // Only global unicast IPv6; reject mapped, local, documentation and transition ranges.
  return net.isIP(ip)===6 && /^[23][0-9a-f]{3}:/i.test(ip) && !/^(2001:|2002:|3fff:)/i.test(ip);
}
async function fetchHtml(value: unknown, redirects=0): Promise<PageHtml>{
  const normalized=urlFor(value);if(!normalized)throw error(400,'Use a public webpage URL.');
  const u=new URL(normalized),host=u.hostname.replace(/^\[|\]$/g,'');
  let dnsTimer: NodeJS.Timeout | undefined;
  const addresses=net.isIP(host)?[{address:host,family:net.isIP(host)}]:await Promise.race([dns.lookup(host,{all:true}),new Promise<never>((_,reject)=>{dnsTimer=setTimeout(()=>reject(error(408,'Preview DNS timed out.')),2000);})]).finally(()=>clearTimeout(dnsTimer));
  if(!addresses.length||addresses.some(a=>!publicAddress(a.address)))throw error(400,'Use a public webpage URL.');
  const selected=addresses[0];
  return new Promise<PageHtml>((resolve,reject)=>{
    const request=(u.protocol==='https:'?https:http).get(u,{headers:{'User-Agent':'HadithDB-LinkPreview/1.0','Accept':'text/html','Accept-Encoding':'identity'},lookup:(_host,options,cb)=>options.all ? cb(null,[selected]) : cb(null,selected.address,selected.family)},response=>{
      if([301,302,303,307,308].includes(response.statusCode || 0)){
        response.resume();if(redirects>=3)return reject(error(400,'Too many redirects.'));
        let next;try{next=new URL(response.headers.location!,u).href;}catch{return reject(error(400,'Invalid redirect.'));}
        fetchHtml(next,redirects+1).then(resolve,reject);return;
      }
      if(response.statusCode!==200||!String(response.headers['content-type']).includes('text/html')){response.resume();return reject(error(400,'This link does not provide a webpage preview.'));}
      const chunks: Buffer[]=[];let size=0,complete=false;
      response.on('data',chunk=>{if(complete)return;const remaining=512*1024-size;chunks.push(chunk.subarray(0,remaining));size+=Math.min(chunk.length,remaining);if(size>=512*1024){complete=true;resolve({html:Buffer.concat(chunks).toString('utf8'),url:u.href});response.destroy();}});
      response.on('end',()=>resolve({html:Buffer.concat(chunks).toString('utf8'),url:u.href}));response.on('error',reject);
    });
    const deadline=setTimeout(()=>request.destroy(error(408,'Preview timed out.')),6000);request.on('close',()=>clearTimeout(deadline));request.on('error',reject);
  });
}
function videoFor(value: unknown){
  const valueUrl=urlFor(value);if(!valueUrl)return null;const u=new URL(valueUrl),host=u.hostname.toLowerCase();let id;
  if(['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(host)){
    id=host==='youtu.be'?u.pathname.slice(1).split('/')[0]:u.searchParams.get('v')||u.pathname.match(/^\/(?:live|shorts|embed)\/([^/]+)/)?.[1];
    if(/^[\w-]{11}$/.test(id||''))return {type:'iframe',src:'https://www.youtube-nocookie.com/embed/'+id};
  }
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)){
    id=u.pathname.match(/(?:^\/|\/video\/)(\d+)(?:\/|$)/)?.[1];if(id)return {type:'iframe',src:'https://player.vimeo.com/video/'+id};
  }
  if(u.protocol==='https:' && /\.(mp4|webm|ogv)$/i.test(u.pathname))return {type:'video',src:u.href};
  return null;
}
function placeholders($: CheerioAPI){
  $('p').each((_,p)=>{
    const paragraph=$(p),children=paragraph.children();
    if(children.length!==1||children[0].tagName!=='a'||paragraph.text().trim()!==children.text().trim())return;
    const url=sourcePreview(children.attr('href') || '')?.url || urlFor(children.attr('href'));if(!url)return;
    if(videoFor(url) && $('.markdown-video-previews').length)return;
    const block=$('<div class="community-link-preview"></div>').attr('data-preview-url',url);
    block.append($('<a></a>').attr({href:url,rel:'ugc nofollow noopener',target:'_blank'}).text(children.text().trim()||new URL(url).hostname));paragraph.replaceWith(block);
  });
}
function extract(html: string){
  const $=load(html,null,false),seen=new Set(),parts: string[]=[];
  $('img,.community-link-preview,a[href]').each((_,el)=>{
    if(parts.length>=4 || $(el).parents('.community-link-preview, .markdown-video-previews').length)return;
    const node=$(el),href=node.attr('data-preview-url')||node.attr('href'),src=node.attr('src');
    if(el.tagName==='a'&&!videoFor(href))return;
    const key=src||href;if(!key||seen.has(key))return;seen.add(key);
    if(el.tagName==='a')parts.push($('<div class="community-link-preview"></div>').attr('data-preview-url',href!).append(node.clone()).toString());
    else parts.push($.html(el));
  });
  return parts.join('');
}
function limitFeedPreviews(items: {mediaHtml?: string; kind: string}[]){
  for(const item of items){
    if(!item.mediaHtml || !['article','note'].includes(item.kind))continue;
    const $=load(item.mediaHtml,null,false),limit=item.kind==='article'?0:1;
    $('.community-link-preview').slice(limit).remove();
    item.mediaHtml=$.html();
  }
}
function imageType(buffer: unknown){
  if(!Buffer.isBuffer(buffer)||buffer.length<12||buffer.length>MAX_IMAGE)throw error(400,'Choose an image up to 5 MB.');
  if(buffer.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&buffer.length>=24&&buffer.toString('ascii',12,16)==='IHDR'){
    const w=buffer.readUInt32BE(16),h=buffer.readUInt32BE(20);if(!w||!h||w*h>40000000)throw error(400,'Image dimensions are too large.');return 'image/png';
  }
  if(buffer[0]===255&&buffer[1]===216&&buffer[2]===255)return 'image/jpeg';
  if(/^GIF8[79]a$/.test(buffer.toString('ascii',0,6))){const w=buffer.readUInt16LE(6),h=buffer.readUInt16LE(8);if(!w||!h||w*h>40000000)throw error(400,'Image dimensions are too large.');return 'image/gif';}
  if(buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP')return 'image/webp';
  throw error(400,'Choose a PNG, JPEG, GIF, or WebP image.');
}
async function optimizeUpload(data: Buffer){
  const mime=imageType(data);
  // Preserve animated PNGs: the PNG loader can expose just the first frame.
  if(mime==='image/png' && data.includes(Buffer.from('acTL')))return {mime,data};
  const sharp=sharpModule;
  try{
    const image=sharp(data,{animated:true,limitInputPixels:40000000});
    const encoded=await image.autoOrient().webp({quality:83,alphaQuality:100}).toBuffer();
    return encoded.length<data.length ? {mime:'image/webp',data:encoded} : {mime,data};
  }catch{
    throw error(400,'The uploaded image could not be decoded.');
  }
}
async function upload(user: AccountProfile, input: Buffer){
  await Community.authorFor(user);
  const {mime,data}=await optimizeUpload(input);
  const id=crypto.randomBytes(16).toString('hex');
  await editTransaction(async ({rows, write})=>{
    await rows('SELECT uid FROM community_authors WHERE uid=? FOR UPDATE',[user.uid]);
    const [quota]=await rows('SELECT COALESCE(SUM(bytes),0) bytes,SUM(created_at>DATE_SUB(NOW(),INTERVAL 1 HOUR)) recent FROM community_media WHERE user_uid=?',[user.uid]);
    if(Number(quota.bytes)+data.length>100*1024*1024||Number(quota.recent)>=20)throw error(429,'Image upload limit reached. Please try again later.');
    await write('INSERT INTO community_media (id,user_uid,mime,bytes,data) VALUES (?,?,?,?,?)',[id,user.uid,mime,data.length,data]);
  });
  await communityMediaCache.load(id,{mime,bytes:data.length},async()=>({mime,data}));
  return {url:'/community/media/'+id,mime};
}
async function image(id: string, user?: AccountProfile | null, isFresh?: (etag: string) => boolean){
  if(!/^[a-f0-9]{32}$/.test(id))throw error(404,'Image not found.');
  await Community.ensure();
  const Cache=communityMediaCache;
  const url='/community/media/'+id;
  const coverFrom=`FROM community_media m JOIN community_posts p ON
    (p.cover_url=? OR (p.status='published' AND p.public_cover_url=?))
    WHERE m.id=? AND p.status<>'deleted'`;
  const coverArgs=[url,url,id];
  const [cover]=await Community.sql<MediaMetadata>('SELECT m.mime,m.bytes,p.id AS post_id,p.version '+coverFrom+' ORDER BY p.id LIMIT 1',coverArgs);
  const accessFrom=`FROM community_media m WHERE m.id=? AND (m.user_uid=? OR ? OR EXISTS(
    SELECT 1 FROM community_posts p WHERE p.author_uid=m.user_uid AND p.status='published' AND LOCATE(CONCAT('/community/media/',m.id),p.public_markdown)>0
  ) OR EXISTS(SELECT 1 FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.author_uid=m.user_uid AND c.deleted=0 AND p.status='published' AND LOCATE(CONCAT('/community/media/',m.id),c.markdown)>0))`;
  const accessArgs=[id,user?.uid||'',Community.moderator(user)?1:0];
  const metadata=cover || (await Community.sql<MediaMetadata>('SELECT m.mime,m.bytes '+accessFrom,accessArgs))[0];
  const deny=async()=>{await Cache.remove(id).catch(()=>{});throw error(404,'Image not found.');};
  if(!metadata)return deny();
  const etag=cover ? '"'+id+'-'+cover.post_id+'-'+cover.version+'"' : undefined;
  if(etag && isFresh?.(etag))return {cacheable:true,etag,notModified:true};
  const image=await Cache.load(id,metadata,async()=>{
    const [row]=await Community.sql<RowDataPacket & {mime:string;data:Buffer}>('SELECT m.mime,m.data '+(cover?coverFrom:accessFrom)+' LIMIT 1',cover?coverArgs:accessArgs);
    return row || deny();
  });
  return {...image,cacheable:Boolean(cover),etag};
}
function metadata(html: string,url: string){
  const $=load(html);const meta=(name: string)=>$(`meta[property="${name}"],meta[name="${name}"]`).first().attr('content');
  const clean=communitySourcePreview.plain;
  const title=clean(meta('og:title')||meta('twitter:title')||$('title').first().text()||$('main h1,article h1,h1').first().text()||new URL(url).hostname).slice(0,300);
  const body=$('article,main').first().clone();body.find('script,style,nav,header,footer,aside,form').remove();
  const paragraphs=body.find('p').map((_,p)=>clean($(p).text())).get().filter(text=>text.length>=50);
  const description=communitySourcePreview.excerpt(meta('og:description')||meta('twitter:description')||meta('description')||paragraphs.slice(0,2).join(' '),600);
  let image=null;
  const candidates=[meta('og:image:secure_url'),meta('og:image'),meta('og:image:url'),meta('twitter:image'),$('article img,main img').first().attr('src'),$('link[rel="apple-touch-icon"],link[rel="icon"]').first().attr('href')];
  for(const raw of candidates){try{if(raw){const candidate=urlFor(new URL(raw,url).href);if(candidate&&new URL(candidate).protocol==='https:'){image=candidate;break;}}}catch{}}
  return {title,description,image};
}
// Only explicit Open Graph fields override the source-aware fallback.
function openGraph(html: string,url: string) {
  const $=load(html), result: PreviewFields={};
  const value=(name: string)=>$(`meta[property="${name}"],meta[name="${name}"]`).map((_,node)=>$(node).attr('content')?.trim()).get().find(Boolean);
  const Source=communitySourcePreview;
  const title=Source.plain(value('og:title')),description=Source.excerpt(value('og:description'),600);
  if(title)result.title=title.slice(0,300);
  if(description)result.description=description;
  for(const raw of [value('og:image:secure_url'),value('og:image'),value('og:image:url')]) {
    try {const image=raw&&urlFor(new URL(raw,url).href);if(image&&new URL(image).protocol==='https:'){result.image=image;result.imageKind='cover';break;}} catch (_) {}
  }
  return result;
}
async function sourceOpenGraph(value: string) {
  if(!urlFor(value))return {}; // Local/private previews never trigger server-side fetching.
  try {const page=await fetchHtml(value);return openGraph(page.html,page.url);} catch (_) {return {};}
}
function fallbackMetadata(value: string) {
  const parsed=new URL(value);
  let segment=parsed.pathname.split('/').filter(Boolean).pop() || '';
  try{segment=decodeURIComponent(segment);}catch{}
  segment=segment.replace(/\.(?:html?|php|aspx?)$/i,'').replace(/[-_]+/g,' ').trim();
  const title=segment ? segment.charAt(0).toUpperCase()+segment.slice(1) : parsed.hostname;
  const image = new URL('/apple-touch-icon.png', parsed.origin).href;
  return {title:title.slice(0,300),description:`Read ${title} on ${parsed.hostname}.`,image};
}
function completePreview(data: PreviewFields,url: string) {
  const fallback=fallbackMetadata(url),hostname=new URL(url).hostname;
  if (data.image && /\/api\/community\/(?:source|link)-preview-image\?/.test(data.image)) data={...data,image:null};
  return {...data,title:data.title && data.title!==hostname?data.title:fallback.title,description:data.description || fallback.description,image:data.image || fallback.image};
}
type SourcePreview = Omit<Source, "image"> & {image: string | null};
const sourcePreviewRequests=new Map<string, Promise<SourcePreview>>();
async function cachedSourcePreview(value: string,source: Source) {
  // Separate these rich source records from older hostname-only generic entries.
  const hash=crypto.createHash('sha256').update('source-v1:'+value).digest('hex');
  let cached,cacheAvailable=false;
  try {
    await Community.ensure();cacheAvailable=true;
    [cached]=await Community.sql<PreviewRow>('SELECT title,description,image,updated_at FROM community_link_previews WHERE url_hash=?',[hash]);
  } catch (_) { /* A cache outage must not prevent a source preview. */ }
  const usable=cached?.title && cached?.description && cached?.image && !/\/api\/community\/(?:source|link)-preview-image\?/.test(cached.image);
  const current=cached && usable ? {...source,title:cached.title,description:cached.description,image:cached.image,imageKind:'icon'} : null;
  if(current && cached && Date.now()-new Date(cached.updated_at).getTime()<86400000)return current;
  if(!sourcePreviewRequests.has(value)) {
    const work=(async()=>{
      const [fallback,og]=await Promise.all([communitySourcePreview.enrich(value),sourceOpenGraph(value)]);
      const result={...(fallback || source),...og};
      if(cacheAvailable)try {
        await Community.sql('INSERT INTO community_link_previews (url_hash,url,title,description,image) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),description=VALUES(description),image=VALUES(image),updated_at=CURRENT_TIMESTAMP(3)',[hash,value,result.title,result.description,result.image]);
      } catch (_) { /* Still return the completed preview. */ }
      return result;
    })();
    sourcePreviewRequests.set(value,work);
    work.finally(()=>sourcePreviewRequests.delete(value)).catch(()=>{});
  }
  const pending=sourcePreviewRequests.get(value)!;
  // Existing cards remain fast while stale metadata refreshes in the background.
  if(current){pending.catch(()=>{});return current;}
  return pending;
}
async function preview(value: string,refresh=true){
  const source=sourcePreview(value);if(source)return cachedSourcePreview(value,source);
  let parsed;try{parsed=new URL(value);}catch{throw error(400,'Enter a valid webpage or video URL.');}
  const siteOrigins=[runtime.settings?.site?.url,runtime.settings?.blog?.url].filter(Boolean).map(base=>new URL(base).origin);
  const ownBlog=siteOrigins.includes(parsed.origin) && parsed.pathname.startsWith('/blog/') && !parsed.username && !parsed.password;
  const url=ownBlog?parsed.href:urlFor(value);if(!url)throw error(400,'Enter a valid webpage or video URL.');await Community.ensure();
  if(ownBlog) {
    let slug;try{slug=decodeURIComponent(parsed.pathname.slice(6));}catch{slug='';}
    const [row]=await Community.sql("SELECT p.public_title,p.public_cover_url,p.public_subtitle,l.attributes_json FROM community_blog_imports l JOIN community_posts p ON p.id=l.post_id WHERE l.slug=? AND p.status='published'",[slug]);
    if(row){const meta=JSON.parse(row.attributes_json);let cover=(row.public_cover_url ?? meta.cover) || '/static/img/pearls_of_the_deep.jpg';
      const image=new URL(cover,runtime.settings.blog?.url.replace(/\/$/,'')+'/').href;
      return {url,...completePreview({title:row.public_title,description:row.public_subtitle ?? meta.subtitle ?? meta.description ?? '',image:/^https?:/.test(image)?image:null},url),...await sourceOpenGraph(value),video:null};}
    if(!urlFor(url))throw error(404,'Blog post not found.');
  }
  const hash=crypto.createHash('sha256').update(url).digest('hex');
  const [cached]=await Community.sql<PreviewRow>('SELECT title,description,image,updated_at FROM community_link_previews WHERE url_hash=?',[hash]);
  const video=videoFor(url);
  const youtubeId=video?.src.match(/youtube-nocookie\.com\/embed\/([\w-]{11})$/)?.[1];
  let result:PreviewFields=cached||{title:video?'Video on '+new URL(url).hostname:new URL(url).hostname,description:'',image:youtubeId?'https://i.ytimg.com/vi/'+youtubeId+'/hqdefault.jpg':null};
  const incomplete=cached&&(!cached.image||!cached.description||!cached.title||cached.title===new URL(url).hostname);
  if(refresh&&(!cached||incomplete||Date.now()-new Date(cached.updated_at).getTime()>86400000)){
    try{const fetched=await fetchHtml(url);result=completePreview(metadata(fetched.html,fetched.url),url);
      await Community.sql('INSERT INTO community_link_previews (url_hash,url,title,description,image) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),description=VALUES(description),image=VALUES(image),updated_at=CURRENT_TIMESTAMP(3)',[hash,url,result.title,result.description,result.image]);
    }catch{ /* Keep a useful link/video card when metadata is unavailable. */ }
  }
  // Video-specific thumbnails must win over cached channel logos or generic favicons.
  if (youtubeId) result = {...result, image:'https://i.ytimg.com/vi/'+youtubeId+'/hqdefault.jpg'};
  return {url,...completePreview(result,url),video:videoFor(url)};
}
async function prepare(markdown: string, kind?: string){
  // Link metadata and images hydrate independently; saving or posting never waits for them.
  return Community.content(markdown, 280, { linkPreviews: kind !== 'article' });
}
export default {urlFor,publicAddress,videoFor,placeholders,extract,limitFeedPreviews,imageType,upload,image,preview,prepare,metadata,fetchHtml,openGraph};

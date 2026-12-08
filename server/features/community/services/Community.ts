import { indexedArticleCards } from "../indexedArticleCards.js";
import { communityFilterConcurrency, communityFiltersBusy } from "../../../../shared/community-filter-capacity.js";
import communityName from "./CommunityName.js";
import crypto from "crypto";
import createError from "http-errors";
import Frontmatter from "../../notebook/services/NotebookFrontmatter.js";
import contentMarkdown from "../../notebook/services/ContentMarkdown.js";
import UserAvatar from "../../account/services/UserAvatar.js";
import {pool} from "../../../db.js";
import {editTransaction, type EditQueries} from "../../../editTransaction.js";
import {hasDatabaseCode} from "../../../dbErrors.js";
import {scopeWhere, type ActivityId, type Member, type VoteTarget, type FeedParameters} from "./activityFeed.js";
import type {RowDataPacket, QueryValues} from "mysql2";
type Row = Omit<RowDataPacket,"constructor">;
interface AuthorRow extends RowDataPacket {uid:string;handle:string;profile_visibility?:string}
interface FeedOptions {scope?:string; kind?:string; author?:string; offset?:string|number; cursor?:string;category?:string;tag?:string}
interface PostInput {kind?:string; title?:string; markdown?:string; subtitle?:string; category?:string; tags?:string; action?:string; notifyEmail?:boolean; version?:number; convertToArticle?:boolean;convertToNote?:boolean;relatedArticleUrl?:string;coverUrl?:string;parentId?:ActivityId|null;commentId?:ActivityId; reason?:string; bio?:string; name?:string;handle?:string;visibility?:string;photo?:string}
export interface FeedItem extends VoteTarget {canEdit?:boolean;id:ActivityId;activity:string;kind:string;title:string;url:string; feedHtml?:string; mediaHtml?:string; html?:string; excerpt?:string;activityAt:string|number|Date; author:{handle:string;name?:string}; status?:string;publishedAt?:string;publicUpdatedAt?:string}

import * as cheerioModule from "cheerio";
import fs from "fs";
import path from "path";
import settingsModule from "../../../../scripts/config.js";
import communityDrive from "./CommunityDrive.js";
import communityProfileVisibility from "./CommunityProfileVisibility.js";
import communitySubtitle from "./CommunitySubtitle.js";
import communityTaxonomy from "./CommunityTaxonomy.js";
import communityRelated from "./CommunityRelated.js";
import communityCover from "./CommunityCover.js";
import communityAlerts from "./CommunityAlerts.js";
import communityVisibility from "./CommunityVisibility.js";
import communityPostIdentity from "./CommunityPostIdentity.js";
import communityPublicUpdated from "./CommunityPublicUpdated.js";
import userSettings from "../../account/services/UserSettings.js";
import blogPageCache from "./BlogPageCache.js";
import { postChanged, authorChanged } from "../publicationChanges.js";
import communityProfilePhoto from "./CommunityProfilePhoto.js";
import communityBio from "./community-bio.js";
import communityMedia from "./CommunityMedia.js";
import contentIdentity from "../../notebook/services/ContentIdentity.js";
import { decorateImportedArticles } from "./importedArticles.js";
import communityLikes from "./CommunityLikes.js";
import communityInteractions from "./CommunityInteractions.js";
import communityFeedFilters from "./CommunityFeedFilters.js";
import communityActivityIndex from "./CommunityActivityIndex.js";
import blogCover from "./BlogCover.js";
import communityReflections from "./CommunityReflections.js";
import communityHadithPosts from "./CommunityHadithPosts.js";




const { load } = cheerioModule;

let ready:Promise<void>|null;
async function sql<R extends RowDataPacket = RowDataPacket>(statement:string, values?:QueryValues):Promise<R[]> {
  return (await pool.query<R[]>(statement, values))[0];
}
async function ensure() {
  if (!ready) ready = (async () => {
    const schema = fs.readFileSync(path.join(settingsModule.root, 'server/sql/community.sql'), 'utf8');
    for (const statement of schema.split(';').map(s => s.trim()).filter(Boolean)) await sql(statement);
    await communityDrive.ensure();
    await communityName.migrate(sql);
    await communityProfileVisibility.migrate(sql);
    await communitySubtitle.migrate(sql);
    await communityTaxonomy.migrate(sql);
    await communityRelated.migrate(sql);
    await communityCover.migrate(sql);
    await communityAlerts.migrate(sql);
    await communityVisibility.migrate(sql);
    await communityPostIdentity.migrate(sql);
    await communityPublicUpdated.migrate(sql);
  })().catch(err => { ready = null; throw err; });
  return ready;
}
async function transaction<T>(work:(select:EditQueries["rows"],write:EditQueries["write"])=>Promise<T>) {
  await ensure();
  return editTransaction(({rows,write}) => work(rows,write));
}
function id(value: unknown) {
  if (!/^[1-9]\d{0,14}$/.test(String(value)) || !Number.isSafeInteger(Number(value))) throw createError(400, 'Invalid ID.');
  return Number(value);
}
function text(value: unknown, max: number, label: string, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw createError(400, `${label} ${required ? 'is required and ' : ''}must be at most ${max} characters.`);
  return value.trim();
}
function nameFor(user: Member) {
  const name = String(user.name || '').trim();
  return !name || name === user.email || /\S+@\S+/.test(name) ? 'Author' : name.slice(0, 120);
}
function moderator(user:Member|null|undefined = null) { return !!user?.uid && (process.env.COMMUNITY_MODERATOR_UIDS || '').split(',').map(s => s.trim()).filter(Boolean).includes(user.uid); }
async function admin(user:Member|null|undefined = null) {return !!user?.uid && (user.admin === true || await userSettings.isAdminUser(user.uid));}
function moderationEnabled() { return process.env.COMMUNITY_MODERATION_ENABLED === 'true'; }
async function canModerate(user:Member|null|undefined = null) { return moderator(user) || await admin(user); }
async function markBlog(user:Member,postId:ActivityId,enabled:boolean) {
  if(!await admin(user))throw createError(403,'Administrator access required.');
  if(typeof enabled!=='boolean')throw createError(400,'Choose whether to feature this article on the Blog.');
  await transaction(async q=>{
    const row=(await q('SELECT kind,status FROM community_posts WHERE id=? FOR UPDATE',[id(postId)]))[0];
    if(!row)throw createError(404,'Article not found.');
    if(enabled && (row.kind!=='article'||row.status!=='published'))throw createError(400,'Only published articles can be marked as blog posts.');
    if(enabled)await q('INSERT IGNORE INTO community_blog_posts (post_id,marked_by) VALUES (?,?)',[id(postId),user.uid]);
    else await q('DELETE FROM community_blog_posts WHERE post_id=?',[id(postId)]);
  });
  await blogPageCache.invalidate();
  await postChanged(id(postId));
  return {isBlog:enabled};
}
async function authorFor(user: Member) {
  await ensure();
  await sql(`INSERT INTO community_authors (uid, handle, name, email, custom_name) VALUES (?, ?, ?, ?, 0)
    ON DUPLICATE KEY UPDATE email=VALUES(email),
      custom_name=IF(custom_name IS NULL OR custom_name=1, BINARY name<>BINARY VALUES(name), 0)`, [user.uid, 'author-' + crypto.randomBytes(8).toString('hex'), nameFor(user), user.email || null]);
  const author = (await sql<AuthorRow>('SELECT * FROM community_authors WHERE uid=?', [user.uid]))[0];
  await UserAvatar.decorateAuthors([author]);
  return author;
}
function publicAuthor(row: Row) { return { handle: row.handle, name: communityName(row.name, row.custom_name), photo: row.photo, avatarFallback: row.avatarFallback }; }
async function canonicalHandle(handle: string) {
  await ensure();
  const rows = await sql('SELECT a.handle FROM community_author_aliases x JOIN community_authors a ON a.uid=x.author_uid WHERE x.handle=?', [handle]);
  return rows[0]?.handle || handle;
}
async function profile(handle: string, user:Member|null|undefined = null) {
  if (!user?.uid) throw createError(401, 'Please sign in to view profiles.');
  handle = await canonicalHandle(handle);
  const row = (await sql<AuthorRow>(`SELECT a.uid, a.handle, a.name, a.custom_name, a.profile_visibility, a.bio,
    (SELECT COUNT(*) FROM community_follows f WHERE f.author_uid=a.uid) AS followers,
    (SELECT COUNT(*) FROM community_posts p WHERE p.author_uid=a.uid AND p.status='published') AS posts,
    (SELECT COUNT(*) FROM community_follows f WHERE f.follower_uid=a.uid) AS following,
    ((SELECT COUNT(*) FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.author_uid=a.uid AND c.deleted=0 AND p.status='published') +
     (SELECT COUNT(*) FROM hadiths_comments c WHERE CONVERT(c.user_uid USING utf8mb4) COLLATE utf8mb4_bin=a.uid AND COALESCE(c.deleted,0)=0 AND c.text IS NOT NULL AND TRIM(c.text)<>'') +
     (SELECT COUNT(*) FROM blog_comments c WHERE CONVERT(c.user_uid USING utf8mb4) COLLATE utf8mb4_bin=a.uid AND COALESCE(c.deleted,0)=0 AND c.text IS NOT NULL AND TRIM(c.text)<>'')) AS comments
    FROM community_authors a WHERE a.handle=?`, [handle]))[0];
  communityProfileVisibility.check(row, user);
  await UserAvatar.decorateAuthors([row]);
  const { uid, custom_name, ...rest } = row;
  const result: Row = rest;
  result.publicName = communityName(row.name, custom_name);
  result.name = user?.uid && user.uid === uid ? row.name : communityName(row.name, row.custom_name);
  return result;
}
async function handleAvailability(user: Member, input:unknown, current:AuthorRow|null = null) {
  if (!user?.uid) throw createError(401, 'Please sign in.');
  current = current || await authorFor(user);
  const handle = String(input || '').toLowerCase();
  try {
    if (!/^[a-z0-9_.-]{3,40}$/.test(handle) || ['following', 'mine', 'write', 'moderation', 'unsubscribe'].includes(handle)) throw createError(400, 'Choose a handle of 3–40 letters, numbers, periods, underscores, or hyphens.');
    if (handle !== current.handle && /^author-[a-f0-9]{16}$/.test(handle)) throw createError(400, 'Choose a personal handle.');
    if (handle !== current.handle && !/^author-[a-f0-9]{16}$/.test(current.handle)) throw createError(400, 'Your public handle is permanent.');
  } catch (err) { return { handle, available: false, error: err instanceof Error ? err.message : String(err) }; }
  const taken = await sql(`SELECT uid FROM community_authors WHERE handle=? AND uid<>?
    UNION ALL SELECT author_uid AS uid FROM community_author_aliases WHERE handle=? AND author_uid<>? LIMIT 1`,
  [handle, user.uid, handle, user.uid]);
  return { handle, available: !taken.length, error: taken.length ? 'This handle is taken.' : '' };
}
async function saveProfile(user: Member, input: PostInput) {
  const photo = communityProfilePhoto.parse(input.photo);
  const current = await authorFor(user);
  const name = text(input.name, 120, 'Display name', true);
  if (/\S+@\S+/.test(name)) throw createError(400, 'Use a public display name rather than an email address.');
  const Bio = communityBio;
  const bioInput = input.bio === undefined ? '' : input.bio;
  const bioError = Bio.error(bioInput);
  if (bioError) throw createError(400, bioError);
  const bio = Bio.normalize(bioInput);
  const visibility = communityProfileVisibility.value(input.visibility, current.profile_visibility || 'public');
  // Handles are permanent once chosen; generated handles may be replaced once.
  const handle = String(input.handle || current.handle).toLowerCase();
  const availability = await handleAvailability(user, handle, current);
  if (!availability.available) throw createError(409, availability.error);
  try {
    await transaction(async (q, write) => {
      const result = await write('UPDATE community_authors SET name=?, bio=?, handle=?, custom_name=?, profile_visibility=? WHERE uid=? AND handle=?', [name, bio, handle, name !== nameFor(user) ? 1 : 0, visibility, user.uid, current.handle]);
      if (!result.affectedRows) throw createError(409, 'Your profile changed. Refresh before saving.');
      await communityProfilePhoto.save(q, user.uid, photo);
    });
  }
  catch (err) { if (hasDatabaseCode(err,'ER_DUP_ENTRY')) throw createError(409, 'This handle is taken.'); throw err; }
  await blogPageCache.invalidate();
  await authorChanged(user.uid);
  return profile(handle, user);
}
function content(markdown: unknown, excerptLimit = 280, { linkPreviews = true } = {}) {
  const body = Frontmatter.exportFields(text(markdown, 1000000, 'Content', true)).body;
  if (!body.trim()) throw createError(400, 'Content is required.');
  const $ = load(contentMarkdown.renderPublic(body), null, false);
  $('[data-notebook-reference], .notebook-expand-reference').remove();
  $('[data-notebook-wiki]').each((_, el) => { $(el).replaceWith($(el).contents()); });
  // Published HTML must never expose private Drive files or notebook destinations.
  $('a').each((_, el) => {
    const href = $(el).attr('href') || '';
    if (/drive\.google\.com|docs\.google\.com|(?:^|\/)notebook(?:[/?#]|$)|[?&]note_source=/i.test(href)) $(el).replaceWith($(el).contents());
    else $(el).attr('rel', 'ugc nofollow noopener');
  });
  $('img').each((_, el) => { if (/drive\.google\.com|docs\.google\.com/i.test($(el).attr('src') || '')) $(el).remove(); });
  if (linkPreviews) communityMedia.placeholders($);
  const html = $.html();
  $('.markdown-video-previews').remove();
  return { markdown: body, html, excerpt: Array.from($.text().trim().replace(/\s+/g, ' ')).slice(0, excerptLimit).join('') };
}
// Truncate rendered text, not Markdown source or HTML, so formatting stays valid.
function feedMarkup(html: string, limit: number) {
  const $ = load(html, null, false);
  // Media is displayed once by the feed's existing media preview region.
  $('img,.community-link-preview').remove();
  let remaining = limit;
  function visit(nodes: cheerioModule.AnyNode[]) {
    for (const node of [...nodes]) {
      if (remaining <= 0) { $(node).remove(); continue; }
      if (node.type === 'text') {
        const chars = Array.from(node.data);
        node.data = chars.slice(0, remaining).join('');
        remaining -= Math.min(chars.length, remaining);
      } else if ('children' in node) visit(node.children);
    }
  }
  visit($.root()[0].children);
  return $.html();
}
const displayTitle = contentIdentity.postTitle;
function postView(row: Row, owner = false) {
  const title = owner ? row.title : row.public_title;
  const markdown = owner ? row.markdown : row.public_markdown;
  const rendered = content(markdown || ' ', row.kind === 'note' ? 2000 : 280, { linkPreviews: row.kind !== 'article' });
  return { id: row.id, kind: row.kind, category: (owner ? row.category : row.public_category) || '', isBlog: !!row.is_blog, coverUrl: communityCover.url(owner ? row.cover_url : row.public_cover_url), subtitle: (owner ? row.subtitle : row.public_subtitle) || '', title: String(title || '').trim(), shareTitle: displayTitle(title, rendered.html, row.kind), html: rendered.html,
    feedHtml: feedMarkup(rendered.html, row.kind === 'note' ? 2000 : 280), excerpt: rendered.excerpt, tags: ((owner ? row.tags : row.public_tags) || '').toLowerCase(), publishedAt: row.published_at, publicUpdatedAt: row.public_updated_at,
    author: { handle: row.handle, name: communityName(row.name, row.custom_name) }, guid: row.guid,
    url: communityPostIdentity.url(row), shareUrl: communityPostIdentity.url(row),
    ...(owner ? { draftTitle: row.title, markdown: markdown || '', status: row.status, version: row.version, notifyEmail: !!row.notify_email, updatedAt: row.updated_at } : {}) };
}
export function feedPost(row: Row, owner = false, canEdit = false): FeedItem {
  const { html, markdown, ...summary } = postView(row, owner);
  if (row.is_blog && row.kind === 'article' && row.status === 'published' && !summary.coverUrl) summary.coverUrl = blogCover;
  return { ...summary, status: row.status, canEdit, mediaHtml: (summary.coverUrl ? content('![Article cover]('+encodeURI(summary.coverUrl)+')').html : '') + communityMedia.extract(html), activity: 'post', commentCount: row.comment_count, activityAt: row.status === 'published' ? row.published_at || row.updated_at : row.updated_at };
}
async function post(postId: ActivityId, user:Member|null|undefined = null, editing = false) {
  await ensure();
  const byGuid = communityPostIdentity.valid(postId);
  const row = (await sql('SELECT p.*, a.handle, a.name, a.custom_name, EXISTS(SELECT 1 FROM community_hadith_posts hp WHERE hp.post_id=p.id) AS is_hadith_activity, EXISTS(SELECT 1 FROM community_blog_posts b WHERE b.post_id=p.id) AS is_blog FROM community_posts p JOIN community_authors a ON a.uid=p.author_uid WHERE ' + (byGuid ? 'p.guid=?' : 'p.id=?'), [byGuid ? String(postId).toLowerCase() : id(postId)]))[0];
  const owner = !!user && row?.author_uid === user.uid;
  if (row?.status === 'private' && !owner) throw createError(404, 'Post not found.');
  if (!row || row.status === 'deleted' || (row.status !== 'published' && !owner && !await canModerate(user)) || (editing && !owner)) throw createError(404, 'Post not found.');
  if (editing && row.is_hadith_activity) throw createError(403, 'Generated hadith activity cannot be edited.');
  const result: ReturnType<typeof postView> & VoteTarget & {canHide?:boolean;hiddenFromOthers?:boolean; relatedArticleUrl?:string; generatedActivity:boolean} = {...postView(row, editing || row.status !== 'published'), generatedActivity:!!row.is_hadith_activity};
  result.canHide = owner && ['published','private'].includes(row.status);
  result.hiddenFromOthers = row.status === 'private';
  if (editing) result.relatedArticleUrl = await communityRelated.editorUrl(sql,row.related_article_id);
  const editableCover = result.coverUrl;
  await UserAvatar.decorateAuthors([result.author]);
  await decorateImportedArticles([result]);
  // Imported preview cards may encode URLs or add a presentation fallback.
  // The editor must submit the actual authored cover, not that derived image.
  if (editing) result.coverUrl = editableCover;
  if (!editing && row.status === 'published') {
    result.likeSource = 'post'; result.likeId = row.id;
    await communityLikes.decorate(sql, [result], user);
    await communityInteractions.decorate(sql, [result], user);
  }
  return result;
}
async function queueEmails(q: EditQueries["rows"], postId: ActivityId) {
  await q(`INSERT IGNORE INTO community_email_outbox (post_id, follower_uid)
    SELECT p.id, f.follower_uid FROM community_posts p JOIN community_follows f ON f.author_uid=p.author_uid
    WHERE p.id=? AND p.status='published' AND p.kind IN ('note','article') AND f.email_enabled=1
    AND f.created_at<=p.published_at`, [postId]);
}
async function savePost(user: Member, input: PostInput, postId: ActivityId|null = null) {
  const author = await authorFor(user);
  const kind = input.kind ?? "";
  if (!['note', 'article'].includes(kind)) throw createError(400, 'Choose a post or article.');
  let title = text(input.title || '', 240, 'Title');
  const requestedCategory = communityTaxonomy.category(input.category);
  const requestedSubtitle = input.subtitle === undefined ? undefined : text(input.subtitle, 1000, 'Subtitle');
  const markdown = content(input.markdown).markdown;
  const tags = text(input.tags || '', 500, 'Tags').toLowerCase();
  const action = input.action || 'draft';
  if (!['draft', 'publish', 'unpublish'].includes(action)) throw createError(400, 'Invalid publication action.');
  const notify = input.notifyEmail === true && kind === 'article';
  const publishingAdmin = action === 'publish' && await admin(user);
  if(action==='publish') await communityMedia.prepare(markdown);
  let publicArticleChanged = false, publicPostChanged = false;
  const savedId = await transaction(async (q, write) => {
    let row = null;
    if (postId) {
      row = (await q('SELECT * FROM community_posts WHERE id=? FOR UPDATE', [id(postId)]))[0];
      if (!row || row.status === 'deleted' || row.author_uid !== user.uid) throw createError(404, 'Post not found.');
      if (Number(input.version) !== row.version) throw createError(409, 'This post changed in another tab. Reopen it before saving.');
      if (kind !== row.kind && !((row.kind==='note' && kind==='article' && input.convertToArticle===true || row.kind==='article' && kind==='note' && input.convertToNote===true) && row.status!=='hidden')) throw createError(400, 'The post type cannot be changed after saving.');
      if(row.kind==='article' && kind==='note') {
        if(markdown.length>10000) throw createError(400,'Short posts must be at most 10,000 characters.');
        if((await q('SELECT post_id FROM community_blog_posts WHERE post_id=?',[id(postId)])).length) throw createError(400,'Remove this article from the Blog before converting it.');
      }
      if ((await q('SELECT post_id FROM community_hadith_posts WHERE post_id=?',[id(postId)])).length) throw createError(403, 'Generated hadith activity cannot be edited.');
      if (action === 'publish' && !publishingAdmin && (await q('SELECT post_id FROM community_blog_posts WHERE post_id=?',[id(postId)])).length) throw createError(403, 'Only administrators can publish blog articles.');
    }
    if (row?.status === 'private' && action === 'publish') throw createError(403, 'Unhide this post from your wall before publishing changes.');
    if (row?.status === 'hidden' && action === 'publish') throw createError(403, 'A moderator must restore this post before it can be published.');
    let status = row?.status || 'draft';
    if (action === 'publish') status = !moderationEnabled() || author.trusted || moderator(user) || publishingAdmin ? 'published' : 'pending';
    if (action === 'unpublish' && status !== 'hidden') status = 'draft';
    if(row?.kind==='note' && kind==='article' && action!=='publish') {
      status='draft';
    }
    const publishing = action === 'publish' && status === 'published';
    publicPostChanged = publishing || (row?.status === 'published' && (status !== 'published' || kind !== row.kind));
    publicArticleChanged = publicPostChanged && (kind === 'article' || row?.kind === 'article');
    const publishedAt = row?.published_at || null;
    const publishedTimeSql = publishing ? 'COALESCE(?, CURRENT_TIMESTAMP(3))' : '?';
    const version = (row?.version || 0) + 1;
    const relatedArticleId = kind === 'article' ? await communityRelated.resolve(q,input.relatedArticleUrl,postId,row?.related_article_id) : null;
    const category = kind === 'article' ? requestedCategory ?? row?.category ?? '' : '';
    const subtitle = kind === 'article' ? requestedSubtitle ?? row?.subtitle ?? '' : '';
    const cover = await communityCover.validate(q,user,input.coverUrl,row?.cover_url);
    const publicContentChanged = publishing && (!row || row.status !== 'published' ||
      [[title, row.public_title], [subtitle, row.public_subtitle], [cover, row.public_cover_url],
       [markdown, row.public_markdown], [tags, row.public_tags], [category, row.public_category],
       [relatedArticleId, row.public_related_article_id]].some(([value, previous]) => String(value ?? '') !== String(previous ?? '')));
    const values = [title, subtitle, cover, markdown, tags, category, status, version, notify ? 1 : 0,
      publishing ? title : row?.public_title ?? null, publishing ? subtitle : row?.public_subtitle ?? null, publishing ? cover : row?.public_cover_url ?? null, publishing ? markdown : row?.public_markdown ?? null,
      publishing ? tags : row?.public_tags ?? null, publishing ? category : row?.public_category ?? '', relatedArticleId, publishing ? relatedArticleId : row?.public_related_article_id ?? null, publishedAt];
    let saved = postId;
    if (row) await q(`UPDATE community_posts SET title=?, subtitle=?, cover_url=?, markdown=?, tags=?, category=?, status=?, version=?, notify_email=?,
      public_title=?, public_subtitle=?, public_cover_url=?, public_markdown=?, public_tags=?, public_category=?, related_article_id=?, public_related_article_id=?, published_at=${publishedTimeSql}, public_updated_at=${publicContentChanged ? 'CURRENT_TIMESTAMP(3)' : 'public_updated_at'}, updated_at=CURRENT_TIMESTAMP(3),kind=? WHERE id=?`, [...values, kind, id(postId)]);
    else saved = (await write(`INSERT INTO community_posts (title, subtitle, cover_url, markdown, tags, category, status, version, notify_email,
      public_title, public_subtitle, public_cover_url, public_markdown, public_tags, public_category, related_article_id, public_related_article_id, published_at, author_uid, kind, guid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${publishedTimeSql}, ?, ?, ?)`, [...values, user.uid, kind, crypto.randomUUID()])).insertId;
    await q('INSERT INTO community_revisions (post_id, version, title, subtitle, cover_url, markdown, tags, category, related_article_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [saved, version, title, subtitle, cover, markdown, tags, category, relatedArticleId]);
    if (publishing && !row?.published_at) await queueEmails(q, saved!);
    await communityDrive.enqueue(q, user.uid, saved!);
    return saved!;
  });
  // Private autosaves do not change public HTML or the searchable published snapshot.
  if (publicArticleChanged) await blogPageCache.invalidate();
  {
    await postChanged(savedId);
  }
  return post(savedId, user, true);
}
async function deletePost(user: Member, postId: ActivityId, version: number) {
  await transaction(async q=>{
    const row=(await q('SELECT author_uid,status,version FROM community_posts WHERE id=? FOR UPDATE',[id(postId)]))[0];
    if(!user?.uid || !row || row.author_uid!==user.uid)throw createError(404,'Post not found.');
    if(row.status==='deleted')return;
    if(Number(version)!==row.version)throw createError(409,'This post changed. Reopen it before deleting.');
    await q("UPDATE community_posts SET status='deleted',version=version+1,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?",[id(postId)]);
    await communityDrive.enqueue(q, user.uid, id(postId));
    const legacy=(await q('SELECT slug FROM community_blog_imports WHERE post_id=?',[id(postId)]))[0];
    if(legacy)await q('UPDATE blog_comments SET deleted=1 WHERE post_slug=?',[legacy.slug]);
    await q("UPDATE community_email_outbox SET status='cancelled' WHERE post_id=? AND status IN ('queued','sending')",[id(postId)]);
  });
  await blogPageCache.invalidate();
  await postChanged(id(postId));
}
type FeedResult = Awaited<ReturnType<typeof loadFeed>>;
const filteredReads = new Map<string, Promise<FeedResult>>();
async function feed(options:FeedOptions = {}, user:Member|null|undefined = null) {
  const scope = ['everyone', 'following', 'mine'].includes(options.scope || '') ? options.scope! : 'everyone';
  const filters = communityFeedFilters.normalize(options);
  const kind = filters.category || filters.tag ? 'article' : ['all', 'article', 'note', 'comment', 'like', 'draft', 'hidden'].includes(options.kind || '') ? options.kind! : 'all';
  if (scope !== 'everyone' && !user) throw createError(401, 'Please sign in to see your wall.');
  if (kind === 'hidden' && scope !== 'mine') throw createError(403, 'Hidden items are only available on your own profile.');
  const offset = Number(options.offset || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || (offset > 10000 && !options.cursor)) throw createError(400, 'Invalid page.');
  if (options.author && (typeof options.author !== 'string' || !/^[a-z0-9_.-]{3,40}$/.test(options.author))) throw createError(400, 'Invalid author handle.');
  const load = () => loadFeed(options, user, scope, kind, offset, filters);
  if (user || scope !== 'everyone' || options.author || !(filters.tag || filters.category)) return load();
  const key = JSON.stringify([filters.category, filters.tag, offset, options.cursor]);
  const pending = filteredReads.get(key);
  if (pending) return pending;
  if (filteredReads.size >= communityFilterConcurrency) throw createError(503, communityFiltersBusy);
  const reading = load();
  filteredReads.set(key, reading);
  try { return await reading; }
  finally { filteredReads.delete(key); }
}
async function loadFeed(options: FeedOptions, user: Member | null | undefined, scope: string,
  kind: string, offset: number, filters: ReturnType<typeof communityFeedFilters.normalize>) {
  await ensure();
  if (options.author) options = {...options, author:await canonicalHandle(options.author)};
  const author = options.author ? (await sql<AuthorRow>('SELECT uid, profile_visibility FROM community_authors WHERE handle=?', [options.author]))[0] : null;
  if (options.author) communityProfileVisibility.check(author, user);
  const indexed = await communityActivityIndex.page(sql, {scope,kind,user,author,cursor:options.cursor,offset,...filters});
  if (indexed?.publicCards) {
    const cards = await indexedArticleCards(indexed.rows, filters, offset, options.cursor);
    if (cards) return finishPage(cards, user, offset, indexed, indexed.hasMore, true);
  }
  const selection = indexed?.ids;
  const limit = indexed ? 21 : offset + 21;
  const params: FeedParameters = [];
  let where = scope === 'mine' ? "p.author_uid=? AND p.status<>'deleted'" : "p.status='published'";
  if (scope === 'mine') params.push(user!.uid);
  if (kind === 'hidden') where += " AND p.status='private'";
  if (kind === 'draft') { where += scope === 'mine' ? " AND p.status='draft'" : ' AND 1=0'; }
  if (scope === 'following') { where += ' AND EXISTS (SELECT 1 FROM community_follows f WHERE f.author_uid=p.author_uid AND f.follower_uid=?)'; params.push(user!.uid); }
  if (author) { where += ' AND p.author_uid=?'; params.push(author.uid); }
  if (kind === 'article' || kind === 'note') { where += ' AND p.kind=?'; params.push(kind); }
  if (filters.category || filters.tag) where += ' AND ' + communityFeedFilters.predicate(filters, scope, params);
  if (kind === 'note') where += ' AND NOT EXISTS (SELECT 1 FROM community_hadith_posts hp WHERE hp.post_id=p.id)';
  if (selection?.post?.length) { where += ' AND p.id IN (?)'; params.push(selection.post); }
  const postFields = scope === 'mine' ? 'p.*' : `p.id,p.guid,p.kind,p.status,p.author_uid,p.published_at,p.public_updated_at,p.updated_at,
    p.public_category,p.public_cover_url,p.public_subtitle,p.public_title,p.public_markdown,p.public_tags`;
  const posts = ['comment','like'].includes(kind) || (selection && !selection.post?.length) ? [] : await sql(`SELECT ${postFields}, a.handle, a.name, a.custom_name, EXISTS(SELECT 1 FROM community_hadith_posts hp WHERE hp.post_id=p.id) AS is_hadith_activity,
    EXISTS(SELECT 1 FROM community_blog_posts b WHERE b.post_id=p.id) AS is_blog,
    (SELECT COUNT(*) FROM community_comments c WHERE c.post_id=p.id AND c.deleted=0) AS comment_count
    FROM community_posts p JOIN community_authors a ON a.uid=p.author_uid WHERE ${where}
    ORDER BY ${scope === 'mine' ? "CASE WHEN p.status='published' THEN p.published_at ELSE p.updated_at END" : 'p.published_at'} DESC, p.id DESC LIMIT ?`, [...params, limit]);
  let comments:RowDataPacket[] = [];
  if ((kind === 'all' || kind === 'comment') && (!selection || selection.comment?.length)) {
    let cwhere = "p.status='published' AND c.deleted=0";
    const cparams:FeedParameters = [];
    cwhere += scopeWhere(scope,user,author,'c.author_uid',cparams);
    if (selection) { cwhere += ' AND c.id IN (?)'; cparams.push(selection.comment); }
    comments = await sql(`SELECT c.id, c.markdown, c.created_at, p.id AS post_id, p.public_title AS post_title, p.public_markdown AS post_markdown,
      a.handle, a.name, a.custom_name, pa.handle AS post_handle FROM community_comments c
      JOIN community_posts p ON p.id=c.post_id JOIN community_authors a ON a.uid=c.author_uid
      JOIN community_authors pa ON pa.uid=p.author_uid WHERE ${cwhere}
      ORDER BY c.created_at DESC, c.id DESC LIMIT ?`, [...cparams, limit]);
  }
  const items: FeedItem[] = posts.map(row => feedPost(row, scope === 'mine',
    !!user && row.author_uid === user.uid && !row.is_hadith_activity));
  for (const c of comments) items.push({ id: c.id, activity: 'comment', kind: 'comment', author: { handle: c.handle, name: communityName(c.name, c.custom_name) },
    title: String(c.post_title || '').trim(), excerpt: content(c.markdown).excerpt, html: content(c.markdown).html, activityAt: c.created_at,
    url: `/community/@${c.post_handle}/${c.post_id}#comment-${c.id}` });
  if (kind === 'all' || kind === 'comment') items.push(...await communityReflections.feed(sql, { scope, user, author, limit, selection }));
  if (['all','like','hidden'].includes(kind)) items.push(...await communityLikes.feed(sql, { scope, user, author, limit, selection, hiddenOnly:kind==='hidden' }, content));
  if (kind === 'all' || kind === 'hidden') items.push(...await communityInteractions.feed(sql, {scope,user,author,limit,selection,hiddenOnly:kind==='hidden'},'all'));
  items.sort((a, b) => new Date(b.activityAt).getTime() - new Date(a.activityAt).getTime() || Number(b.id) - Number(a.id) || a.activity.localeCompare(b.activity));
  const byKey = new Map(items.map(item => [item.activity + ':' + item.id, item]));
  const pageItems = indexed ? indexed.rows.map(row => {
    const item = byKey.get(row.source + ':' + row.source_id);
    if (item && !item.activityAt && row.cursor_time > '1970-01-01 00:00:00.000') item.activityAt = row.activity_at;
    return item;
  }).filter(item=>item !== undefined) : items.slice(offset, offset + 20);
  return finishPage(pageItems, user, offset, indexed, indexed?.hasMore ?? items.length > offset + 20);
}

async function finishPage(pageItems: FeedItem[], user: Member | null | undefined, offset: number,
  indexed: {cursor: string | null} | null, hasMore: boolean, prepared = false) {
  if (!prepared) {
    await communityHadithPosts.decorate(pageItems);
    await decorateImportedArticles(pageItems);
    communityMedia.limitFeedPreviews(pageItems);
  }
  await communityLikes.decorate(sql, pageItems, user);
  await communityInteractions.decorate(sql,pageItems,user);
  await communityVisibility.decorate(sql, pageItems, user);
  await UserAvatar.decorateAuthors(pageItems.map(item=>item.author));
  return { items: pageItems, hasMore, offset: offset + 20, ...(indexed ? {cursor:indexed.cursor} : {}) };
}
async function recordReflectionVote(user: Member, source: string, targetId: ActivityId, direction: string) {
  if (!['hadiths_comments','blog_comments'].includes(source)) throw createError(400, 'Invalid reflection source.');
  await authorFor(user);
  if (direction === 'up') await sql('INSERT IGNORE INTO community_likes (source,target_id,user_uid) VALUES (?,?,?)',[source,id(targetId),user.uid]);
  else await sql('DELETE FROM community_likes WHERE source=? AND target_id=? AND user_uid=?',[source,id(targetId),user.uid]);
  await sql('DELETE FROM community_dislikes WHERE source=? AND target_id=? AND user_uid=?', [source,id(targetId),user.uid]);
  if (direction === 'down') await sql('INSERT INTO community_dislikes (source,target_id,user_uid,created_at) VALUES (?,?,?,CURRENT_TIMESTAMP(3))', [source,id(targetId),user.uid]);
}
async function like(user: Member, source: string, targetId: ActivityId, enabled: boolean) {
  if (typeof enabled !== 'boolean') throw createError(400, 'Choose like or unlike.');
  await authorFor(user);
  return transaction(q => communityLikes.set(q, source, id(targetId), user, enabled));
}
let anonymousContributors: Promise<Awaited<ReturnType<typeof loadContributors>>> | undefined;
let contributorsExpire = 0;
function contributors(user:Member|null|undefined = null) {
  if (user) return loadContributors(user);
  if (!anonymousContributors || Date.now() >= contributorsExpire) {
    contributorsExpire = Infinity;
    anonymousContributors = loadContributors(null).then(rows => {
      contributorsExpire = Date.now() + 15_000;
      return rows;
    }, error => {
      anonymousContributors = undefined;
      throw error;
    });
  }
  return anonymousContributors;
}
async function loadContributors(user:Member|null) {
  await ensure();
  const rows = await sql<AuthorRow>(`SELECT a.handle,a.name, a.custom_name,SUM(activity.n) AS contributions,
    MAX(f.follower_uid IS NOT NULL) AS following,MAX(COALESCE(f.email_enabled,0)) AS email
    FROM (
      SELECT author_uid AS uid,COUNT(*) AS n FROM community_posts WHERE status='published' GROUP BY author_uid
      UNION ALL SELECT c.author_uid,COUNT(*) FROM community_comments c JOIN community_posts p ON p.id=c.post_id WHERE c.deleted=0 AND p.status='published' GROUP BY c.author_uid
      UNION ALL SELECT CONVERT(user_uid USING utf8mb4) COLLATE utf8mb4_bin,COUNT(*) FROM hadiths_comments WHERE COALESCE(deleted,0)=0 AND text IS NOT NULL AND TRIM(text)<>'' GROUP BY CONVERT(user_uid USING utf8mb4) COLLATE utf8mb4_bin
      UNION ALL SELECT CONVERT(user_uid USING utf8mb4) COLLATE utf8mb4_bin,COUNT(*) FROM blog_comments WHERE COALESCE(deleted,0)=0 AND text IS NOT NULL AND TRIM(text)<>'' GROUP BY CONVERT(user_uid USING utf8mb4) COLLATE utf8mb4_bin
    ) activity JOIN community_authors a ON a.uid=activity.uid
    LEFT JOIN community_follows f ON f.author_uid=a.uid AND f.follower_uid=?
    WHERE a.uid NOT LIKE 'legacy-reflection:%' AND COALESCE(LOWER(TRIM(a.email)), '') NOT IN (?, ?)
    GROUP BY a.uid,a.handle,a.name, a.custom_name ORDER BY contributions DESC,a.name,a.handle LIMIT 5`, [user?.uid || null, 'adnanmukhtar@gmail.com', 'hadithunlocked@gmail.com']);
  await UserAvatar.decorateAuthors(rows);
  return rows.map(row=>({...row,name:communityName(row.name, row.custom_name),contributions:Number(row.contributions),following:!!row.following,email:!!row.email}));
}
async function searchAuthors(query: string) {
  const term = text(query, 120, 'Search').replace(/^@/, '').trim();
  if (!term) return { authors: [], hasMore: false };
  await ensure();
  // Search only the name readers can see, never account emails or hidden surnames.
  const pattern = '%' + term.replace(/[!%_]/g, '!$&') + '%';
  const rows = await sql(`SELECT handle,display_name AS name FROM (
    SELECT handle,CASE
      WHEN TRIM(name)='' OR TRIM(name)='Community member' OR name LIKE '%@%' THEN 'Community member'
      WHEN custom_name=1 THEN TRIM(name)
      ELSE REGEXP_SUBSTR(TRIM(name),'^[^[:space:]]+') END AS display_name
    FROM community_authors WHERE profile_visibility='public' AND uid NOT LIKE 'legacy-reflection:%'
    ) authors WHERE handle LIKE ? ESCAPE '!' OR display_name LIKE ? ESCAPE '!'
    ORDER BY (handle=?) DESC,display_name,handle LIMIT 21`, [pattern, pattern, term]);
  const authors = rows.slice(0, 20).map(row => ({ handle: row.handle, name: communityName(row.name, true) }));
  await UserAvatar.decorateAuthors(authors);
  return { authors, hasMore: rows.length > 20 };
}
async function follow(user: Member, handle: string, enabled: boolean, email?: boolean) {
  handle = await canonicalHandle(handle);
  const me = await authorFor(user);
  const target = (await sql('SELECT uid FROM community_authors WHERE handle=?', [handle]))[0];
  if (!target) throw createError(404, 'Author not found.');
  if (me.uid === target.uid) throw createError(400, 'You cannot follow yourself.');
  if (enabled && email && !me.email) throw createError(400, 'An account email is required for email subscriptions.');
  if (!enabled) {
    await sql('DELETE FROM community_follows WHERE follower_uid=? AND author_uid=?', [user.uid, target.uid]);
    return { following: false, email: false };
  }
  // Only an explicit preference change may overwrite an existing author opt-out.
  await sql(`INSERT INTO community_follows (follower_uid, author_uid, email_enabled, unsubscribe_token) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE email_enabled=COALESCE(?, email_enabled)`,
    [user.uid, target.uid, email ?? true, crypto.randomBytes(32).toString('hex'), email ?? null]);
  return relationship(user, handle);
}
async function relationship(user: Member, handle: string) {
  handle = await canonicalHandle(handle);
  await ensure();
  const rows = await sql(`SELECT f.email_enabled FROM community_follows f JOIN community_authors a ON a.uid=f.author_uid WHERE f.follower_uid=? AND a.handle=?`, [user.uid, handle]);
  return { following: !!rows.length, email: !!rows[0]?.email_enabled };
}
async function subscriptions(user: Member) {
  await ensure();
  const rows = await sql(`SELECT a.handle, a.name, a.custom_name, f.email_enabled AS email FROM community_follows f JOIN community_authors a ON a.uid=f.author_uid WHERE f.follower_uid=? ORDER BY a.name`, [user.uid]);
  return rows.map(row => ({...row, name: communityName(row.name, row.custom_name)}));
}
async function followers(user: Member, offset = 0) {
  await ensure();
  offset = Number(offset);
  if (!Number.isSafeInteger(offset) || offset < 0) throw createError(400, 'Invalid page.');
  const rows = await sql<AuthorRow>(`SELECT a.handle, a.name, a.custom_name FROM community_follows f JOIN community_authors a ON a.uid=f.follower_uid WHERE f.author_uid=? ORDER BY a.name, a.handle LIMIT 51 OFFSET ?`, [user.uid, offset]);
  const items = rows.slice(0, 50).map(row => ({...row, name: communityName(row.name, row.custom_name)}));
  await UserAvatar.decorateAuthors(items);
  return {items, hasMore:rows.length > 50};
}
async function unsubscribe(token: string) {
  await ensure();
  if (!/^[a-f0-9]{64}$/.test(token)) throw createError(400, 'Invalid unsubscribe link.');
  await sql('UPDATE community_follows SET email_enabled=0 WHERE unsubscribe_token=?', [token]);
}
async function comments(postId: ActivityId, user:Member|null|undefined = null) {
  await post(postId); // No draft or hidden discussion may be read publicly.
  const rows = await sql(`SELECT c.*, a.name, a.custom_name, a.handle FROM community_comments c JOIN community_authors a ON a.uid=c.author_uid WHERE c.post_id=? ORDER BY c.created_at, c.id LIMIT 1000`, [id(postId)]);
  const moderationAccess = rows.length ? await canModerate(user) : false;
  const result = rows.map(c => ({ id: c.id, parentId: c.parent_id, deleted: !!c.deleted, html: c.deleted ? '' : content(c.markdown).html,
    author: { handle: c.handle, name: communityName(c.name, c.custom_name) }, likeSource: 'comment', likeId: c.id, createdAt: c.created_at, canDelete: !!user && (user.uid === c.author_uid || moderationAccess) }));
  await communityLikes.decorate(sql, result.filter(comment => !comment.deleted), user);
  await communityInteractions.decorate(sql, result.filter(comment => !comment.deleted), user);
  await UserAvatar.decorateAuthors(result.map(comment=>comment.author));
  return result;
}
async function addComment(user: Member, postId: ActivityId, input: PostInput) {
  await authorFor(user);
  const markdown = content(text(input.markdown, 10000, 'Comment', true)).markdown;
  const parent = input.parentId ? id(input.parentId) : null;
  await transaction(async q => {
    const target = (await q('SELECT status FROM community_posts WHERE id=? FOR UPDATE', [id(postId)]))[0];
    if (!target || target.status !== 'published') throw createError(404, 'Post not found.');
    if (parent && !(await q('SELECT id FROM community_comments WHERE id=? AND post_id=? AND deleted=0', [parent, id(postId)])).length) throw createError(400, 'Reply target not found in this discussion.');
    await q('INSERT INTO community_comments (post_id, parent_id, author_uid, markdown) VALUES (?, ?, ?, ?)', [id(postId), parent, user.uid, markdown]);
  });
  return comments(postId, user);
}
async function deleteComment(user: Member, commentId: ActivityId) {
  await ensure();
  const row = (await sql('SELECT author_uid FROM community_comments WHERE id=?', [id(commentId)]))[0];
  if (!user || !row || (row.author_uid !== user.uid && !await canModerate(user))) throw createError(404, 'Comment not found.');
  await sql('UPDATE community_comments SET deleted=1, markdown=\'\' WHERE id=?', [id(commentId)]);
}
async function report(user: Member, postId: ActivityId, input: PostInput) {
  if (!moderationEnabled()) throw createError(404, 'Moderation is disabled.');
  await post(postId);
  const reason = text(input.reason, 1000, 'Reason', true);
  const commentId = input.commentId ? id(input.commentId) : 0;
  if (commentId && !(await sql('SELECT id FROM community_comments WHERE id=? AND post_id=? AND deleted=0', [commentId, id(postId)])).length) throw createError(404, 'Comment not found.');
  await sql(`INSERT INTO community_reports (reporter_uid, post_id, comment_id, reason) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE reason=VALUES(reason), resolved=0`, [user.uid, id(postId), commentId, reason]);
}
async function moderation(user: Member) {
  if (!await canModerate(user)) throw createError(403, 'Moderator access required.');
  if (!moderationEnabled()) throw createError(404, 'Moderation is disabled.');
  await ensure();
  const pending = await sql(`SELECT p.*, a.handle, a.name, a.custom_name, EXISTS(SELECT 1 FROM community_hadith_posts hp WHERE hp.post_id=p.id) AS is_hadith_activity, EXISTS(SELECT 1 FROM community_blog_posts b WHERE b.post_id=p.id) AS is_blog FROM community_posts p JOIN community_authors a ON a.uid=p.author_uid WHERE p.status IN ('pending','hidden') ORDER BY p.updated_at LIMIT 100`);
  const reports = await sql(`SELECT r.id, r.post_id, r.comment_id, r.reason, p.public_title AS title, a.handle FROM community_reports r JOIN community_posts p ON p.id=r.post_id JOIN community_authors a ON a.uid=p.author_uid WHERE r.resolved=0 AND p.status<>'private' ORDER BY r.created_at LIMIT 100`);
  return { pending: pending.map(p => postView(p, true)), reports };
}
async function moderate(user: Member, postId: ActivityId, input: PostInput) {
  if (!await canModerate(user)) throw createError(403, 'Moderator access required.');
  if (!moderationEnabled()) throw createError(404, 'Moderation is disabled.');
  if (!['approve', 'hide', 'resolve'].includes(input.action || "")) throw createError(400, 'Invalid moderation action.');
  await transaction(async q => {
    const row = (await q('SELECT * FROM community_posts WHERE id=? FOR UPDATE', [id(postId)]))[0];
    if (!row || row.status === 'deleted') throw createError(404, 'Post not found.');
    if (input.action === 'approve') {
      if ((await q('SELECT post_id FROM community_blog_posts WHERE post_id=?',[id(postId)])).length && !await admin(user)) throw createError(403, 'Only administrators can publish blog articles.');
      if (!['pending', 'hidden'].includes(row.status)) throw createError(409, 'This post is no longer awaiting approval.');
      if (Number(input.version) !== row.version) throw createError(409, 'The draft changed. Review the latest version.');
      await q(`UPDATE community_posts SET status='published', public_title=title, public_subtitle=subtitle, public_cover_url=cover_url, public_markdown=markdown, public_tags=tags, public_category=category, public_related_article_id=related_article_id,
        published_at=COALESCE(published_at, CURRENT_TIMESTAMP(3)), public_updated_at=CURRENT_TIMESTAMP(3), version=version+1 WHERE id=?`, [id(postId)]);
      await q('UPDATE community_authors SET trusted=1 WHERE uid=?', [row.author_uid]);
      if (!row.published_at) await queueEmails(q, id(postId));
    } else if (input.action === 'hide') {
      if (input.commentId) await q('UPDATE community_comments SET deleted=1, markdown=\'\' WHERE id=? AND post_id=?', [id(input.commentId), id(postId)]);
      else await q("UPDATE community_posts SET status='hidden', version=version+1 WHERE id=?", [id(postId)]);
    }
    await q('UPDATE community_reports SET resolved=1 WHERE post_id=? AND comment_id=?', [id(postId), input.commentId ? id(input.commentId) : 0]);
  });
  if (!input.commentId && input.action !== 'resolve') {
    await blogPageCache.invalidate();
    await postChanged(id(postId));
  }
}
export default { admin,canModerate,moderationEnabled,markBlog,ensure, sql, transaction, id, content, displayTitle, authorFor, publicAuthor, profile, saveProfile, handleAvailability, moderator,
  post, postView, savePost, deletePost, feed, like, recordReflectionVote, contributors, searchAuthors, follow, relationship, subscriptions, followers, unsubscribe, comments, addComment, deleteComment, report, moderation, moderate };

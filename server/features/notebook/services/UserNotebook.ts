import { notebookSampler } from "../../../../shared/notebook-sampler.js";
import { notebookTags, normalizeSearch } from "../../../../shared/notebook-tags.js";
import type {ResultSetHeader, RowDataPacket} from "mysql2";
interface StoredNote {source_key: string; source_title: string; source_url: string; title?: string; markdown: string; version: number; tags?: unknown}
import {pool} from "../../../db.js";
import createError from "http-errors";
import References from "./NotebookReferences.js";
import Frontmatter from "./NotebookFrontmatter.js";
import contentMarkdown from "./ContentMarkdown.js";
import {hasDatabaseCode} from "../../../dbErrors.js";
type ExportNote = Parameters<typeof Frontmatter.linkedItems>[0] & {markdown: string; title?: string|null; tags?: unknown};
import runtime from "../../../runtime.js";

function parseTags(value: unknown) {
  if (value === undefined || value === null) return [];
  if (typeof value === 'string') value = value.trim().split(/\s+/u).filter(Boolean);
  if (!Array.isArray(value) || value.length > 100) throw createError(400, 'Use up to 100 space-separated tags.');
  const tags = new Map<string,string>();
  for (let tag of value) {
    if (typeof tag !== 'string') throw createError(400, 'Invalid tag.');
    tag = tag.replace(/^#/, '');
    if (tag.length > 200 || !/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*$/u.test(tag)) throw createError(400, 'Separate tags with spaces; use letters, numbers, underscores or hyphens.');
    tags.set(normalizeSearch(tag), tag);
  }
  return [...tags.values()];
}
function storedTags(row: Record<string, unknown>) {
  let values = row.tags;
  if (typeof values === 'string') {
    try { values = JSON.parse(values); } catch (_) { return []; }
  }
  return Array.isArray(values) ? values.filter(tag => typeof tag === 'string') : [];
}
function allTags(text: string, tags: string[] = []) {
  let body = "";
  try { body = Frontmatter.parse(text).body; } catch { /* An unfinished header can occur in a draft. */ }
  return notebookTags(body, contentMarkdown.documentRenderer(), tags);
}
function searchFields(title: string, text: string, tags: string[] = []) {
  return [normalizeSearch(`${title}\n${text}`), '\n' + allTags(text, tags).map(normalizeSearch).join('\n') + '\n'];
}
let ready: Promise<void> | null;
function ensureTable() {
  if (!ready) ready = (async () => {
    await runtime.query(`CREATE TABLE IF NOT EXISTS user_notebook (
    user_uid VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
    source_key VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
    source_title VARCHAR(500) NOT NULL,
    source_url VARCHAR(1000) NOT NULL,
    markdown MEDIUMTEXT NOT NULL,
    title VARCHAR(500) NULL,
    created_at DATETIME(3) NULL,
    tags MEDIUMTEXT NULL,
    search_text MEDIUMTEXT COLLATE utf8mb4_bin NULL,
    search_tags MEDIUMTEXT COLLATE utf8mb4_bin NULL,
    version INT UNSIGNED NOT NULL DEFAULT 1,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_uid, source_key), KEY notebook_updated (user_uid, updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    await runtime.query(`CREATE TABLE IF NOT EXISTS user_notebook_starts (
      user_uid VARCHAR(128) COLLATE utf8mb4_bin PRIMARY KEY
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const columns = await runtime.query('SHOW COLUMNS FROM user_notebook');
    for (const [name, definition] of Object.entries({ search_text: 'MEDIUMTEXT COLLATE utf8mb4_bin NULL', search_tags: 'MEDIUMTEXT COLLATE utf8mb4_bin NULL', tags: 'MEDIUMTEXT COLLATE utf8mb4_bin NULL', title: 'VARCHAR(500) NULL', created_at: 'DATETIME(3) NULL' })) {
      if (!columns.some(column => column.Field === name)) {
        try { await runtime.query(`ALTER TABLE user_notebook ADD COLUMN ${name} ${definition}`); }
        catch (err) { if (!hasDatabaseCode(err, 'ER_DUP_FIELDNAME')) throw err; }
      }
    }
    // An unedited note's modification time is also its creation time.
    await runtime.query('UPDATE user_notebook SET created_at=updated_at WHERE created_at IS NULL AND version=1');
    // Version checks protect edits made by another running process during backfill.
    while (true) {
      const rows = await runtime.query('SELECT user_uid, source_key, source_title, title, markdown, tags, version FROM user_notebook WHERE search_text IS NULL OR search_tags IS NULL LIMIT 100');
      if (!rows.length) break;
      for (const row of rows) await pool.execute('UPDATE user_notebook SET search_text=?, search_tags=? WHERE user_uid=? AND source_key=? AND version=?', [...searchFields([row.source_title, row.title].filter(Boolean).join('\n'), row.markdown, storedTags(row)), row.user_uid, row.source_key, row.version]);
    }
  })().catch(err => { ready = null; throw err; });
  return ready;
}
// Keep the first-use marker after deletion. The marker and the initial note
// commit together so a retry or a second browser cannot recreate the sample.
async function ensureStarted(uid: string) {
  await ensureTable();
  const [started] = await pool.execute<RowDataPacket[]>('SELECT 1 FROM user_notebook_starts WHERE user_uid=?', [uid]);
  if (started.length) return;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [claim] = await conn.execute<ResultSetHeader>('INSERT IGNORE INTO user_notebook_starts (user_uid) VALUES (?)', [uid]);
    if (claim.affectedRows) {
      const [existing] = await conn.execute<RowDataPacket[]>('SELECT 1 FROM user_notebook WHERE user_uid=? LIMIT 1', [uid]);
      if (!existing.length) {
        const {source_key, source_title, source_url, title, markdown} = notebookSampler;
        await conn.execute(`INSERT INTO user_notebook
          (user_uid, source_key, source_title, source_url, title, markdown, search_text, search_tags, tags, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', CURRENT_TIMESTAMP(3))`,
          [uid, source_key, source_title, source_url, title, markdown, ...searchFields(source_title + "\n" + title, markdown)]);
      }
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function cards(uid: string) {
  await ensureStarted(uid);
  const [rows] = await pool.execute<(RowDataPacket & StoredNote)[]>(
    'SELECT source_key, source_title, source_url, title, markdown, tags, version, created_at, updated_at FROM user_notebook WHERE user_uid=?', [uid]);
  return { keys: rows.map(row => row.source_key), notes: rows.map(present), skipped: 0 };
}

function key(value: unknown) {
  if (typeof value !== 'string' || !/^(general(?::[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?|item:\d+|heading:\d+|intro:\d+|sharh:\d+|heading-sharh:\d+|tafsir:[A-Za-z0-9_-]+:\d+:\d+|canonical-heading:[A-Za-z0-9_-]+:[a-z0-9-]+|tafsir-heading:[A-Za-z0-9_-]+:[\d.]+)$/.test(value) || value.length > 191)
    throw createError(400, 'Invalid note source.');
  return value;
}
function sourceUrl(value: unknown) {
  if (typeof value !== 'string' || value.length > 1000 || /[\\\x00-\x20]/.test(value)) throw createError(400, 'Invalid source URL.');
  if (/^\/(?!\/)/.test(value)) return value;
  const allowed = Object.values((runtime.settings || {}).site || {}).filter((v): v is string => typeof v === 'string' && /^https?:\/\//.test(v)).map(v => new URL(v).origin);
  try { const url = new URL(value); if (allowed.includes(url.origin) && !url.username && !url.password) return value; } catch (_) { /* invalid URL */ }
  throw createError(400, 'Invalid source URL.');
}
function render(text: string, options: {includeHidden?: boolean; tagLinks?: boolean} = {}) {
  const body = Frontmatter.parse(text).body;
  return contentMarkdown.finish(contentMarkdown.documentRenderer().render(body, { tagLinks: options.tagLinks, includeHidden: options.includeHidden !== false }), body);
}
function privatePreview(text: string, tags: string[]) {
  let html;
  try { html = render(text, {tagLinks:true}); }
  catch (_) { html = '<pre>' + contentMarkdown.documentRenderer().utils.escapeHtml(text) + '</pre>'; }
  return { html, hashtags: allTags(text, tags) };
}
function exportMarkdown(note: ExportNote) {
  const source = key(note.source_key);
  if (typeof note.markdown !== 'string') throw createError(400, 'Invalid Markdown.');
  const custom = Frontmatter.exportFields(note.markdown);
  custom.attributes = Frontmatter.linkFields(custom.attributes);
  let reference = source;
  if ((source === 'general' || source.startsWith('general:'))) reference = 'general';
  else if (note.source_url) {
    const url = new URL(sourceUrl(note.source_url), 'https://notebook.local');
    reference = decodeURIComponent(url.pathname).replace(/^\/|\/$/g, '') || source;
    if (/^quran\/[a-z][a-z0-9_-]*:\d+(?::\d+)?[a-z]?$/i.test(reference)) reference = reference.slice(6);
  }
  // JSON-quoted strings are valid YAML scalars, including numeric/boolean-like tags.
  const scalar = (value: string) => /^[\p{L}_][\p{L}\p{M}\p{N}_:/.-]*$/u.test(value) && !/^(true|false|null|yes|no|on|off)$/i.test(value) ? value : JSON.stringify(value);
  const tags = allTags(custom.body, parseTags(note.tags));
  const tagYaml = tags.length ? `tags:\n${tags.map(tag => `  - ${scalar(tag)}`).join('\n')}` : 'tags: []';
  const titleYaml = note.title ? `title: ${JSON.stringify(note.title)}\n` : '';
  if (custom.header || note.links_explicit || note.attachments?.length) {
    const fields: Record<string, unknown> = { ...(note.title ? { title: note.title } : {}), tags, ...(note.links_explicit ? {} : { reference }), ...custom.attributes };
    if (!Object.hasOwn(fields, 'links') && (note.links_explicit || note.attachments?.length)) fields.links = Frontmatter.attachmentValues(Frontmatter.linkedItems(note));
    // Keep both notebook tags and custom tags, without duplicate YAML keys.
    if (Array.isArray(fields.tags) && fields.tags.every(tag => typeof tag === 'string'))
      fields.tags = [...new Set([...tags, ...fields.tags])];
    return Frontmatter.serialize(fields, custom.body);
  }
  return `---\n${titleYaml}${tagYaml}\nreference: ${scalar(reference)}\n---\n\n${note.markdown}`;
}
async function expandedDraft<T extends {markdown: string; reference?: string}>(body: T) {
  if (typeof body.markdown !== 'string') throw createError(400, 'Invalid Markdown.');
  const ref = References.reference(body.reference);
  const env = {notebookExpandableReferences: new Set<string>()};
  const custom = Frontmatter.parse(body.markdown);
  contentMarkdown.documentRenderer().render(custom.body, env);
  if (!env.notebookExpandableReferences.has(ref)) throw createError(400, 'This reference is not present in the note.');
  const snapshot = await References.snapshot(ref);
  return { ...body, markdown: custom.header + References.replaceReference(custom.body, ref, contentMarkdown.documentRenderer(), snapshot) };
}
// Return draft edits only; persistence remains in the editor's normal autosave path.
async function autoExpandDraft(body: {markdown: string; newlineOffset: number}) {
  if (typeof body.markdown !== 'string' || body.markdown.length > 200000) throw createError(400, 'Invalid Markdown.');
  const custom = Frontmatter.parse(body.markdown), env = {notebookExpandableReferences: new Set<string>()};
  contentMarkdown.documentRenderer().render(custom.body, env);
  const newline = body.newlineOffset - custom.header.length;
  if (!Number.isInteger(newline) || newline < 0 || custom.body[newline] !== '\n') return { edits: [] };
  const lineStart = custom.body.lastIndexOf('\n', newline - 1) + 1;
  const line = custom.body.slice(lineStart, newline);
  const ref = line.trim().toLowerCase();
  if (!env.notebookExpandableReferences.has(ref)) return { edits: [] };
  const positions: {start: number; end: number; text: string}[] = [];
  References.replaceReference(custom.body, ref, contentMarkdown.documentRenderer(), 'placeholder', positions);
  const eligible = positions.filter(edit => edit.start >= lineStart && edit.end <= newline
    && !custom.body.slice(lineStart, edit.start).trim() && !custom.body.slice(edit.end, newline).trim());
  if (!eligible.length) return { edits: [] };
  let snapshot;
  try { snapshot = await References.snapshot(ref); }
  catch (err) { if (createError.isHttpError(err) && (err.status === 400 || err.status === 404)) return { edits: [] }; throw err; }
  const edits = eligible.map(edit => ({ start: custom.header.length + edit.start, end: custom.header.length + edit.end, text: `\n\n${snapshot}\n\n` }));
  return { edits: edits.sort((a, b) => a.start - b.start) };
}
function present(row: RowDataPacket & StoredNote) {
  const tags = storedTags(row);
  return { ...row, tags, ...privatePreview(row.markdown, tags) };
}
async function get(uid: string, source: string) {
  await ensureTable();
  const [rows] = await pool.query<(RowDataPacket & StoredNote)[]>('SELECT source_key, source_title, source_url, title, markdown, tags, version, created_at, updated_at FROM user_notebook WHERE user_uid=? AND source_key=?', [uid, key(source)]);
  return rows[0] ? present(rows[0]) : null;
}
async function list(uid: string, offset = 0, query = '', tag = '') {
  if (typeof query !== 'string' || query.length > 500 || typeof tag !== 'string' || tag.length > 200)
    throw createError(400, 'Invalid note search.');
  tag = tag.trim().replace(/^#/, '');
  if (tag && !/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*$/u.test(tag)) throw createError(400, 'Invalid hashtag.');
  await ensureTable();
  const conditions = ['user_uid=?'], values = [uid];
  // LOCATE treats %, _ and backslashes literally, unlike LIKE patterns.
  if (query.trim()) { conditions.push('LOCATE(?, search_text)>0'); values.push(normalizeSearch(query.trim())); }
  if (tag) { conditions.push('LOCATE(?, search_tags)>0'); values.push(`\n${normalizeSearch(tag)}\n`); }
  const [rows] = await pool.query<(RowDataPacket & StoredNote)[]>(`SELECT source_key, source_title, source_url, title, markdown, tags, version, created_at, updated_at FROM user_notebook WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC, source_key LIMIT 13 OFFSET ?`, [...values, offset]);
  return { notes: rows.slice(0, 12).map(present), hasMore: rows.length > 12 };
}
async function save(uid: string, body: StoredNote) {
  const source = key(body.source_key);
  if ((source === 'general' || source.startsWith('general:'))) body = { ...body, source_title: 'General note', source_url: '/notebook' };
  if (body.title !== undefined && (typeof body.title !== 'string' || body.title.length > 500)) throw createError(400, 'Titles can contain up to 500 characters.');
  if (typeof body.markdown !== 'string' || (!body.markdown.trim() && !body.title?.trim())) throw createError(400, 'Write a note before saving.');
  if (typeof body.source_title !== 'string' || !body.source_title.trim() || body.source_title.length > 500) throw createError(400, 'Invalid source title.');
  const url = sourceUrl(body.source_url);
  if (!Number.isInteger(body.version) || body.version < 0) throw createError(400, 'Invalid note version.');
  await ensureTable();
  const previous = body.version > 0 && (body.tags === undefined || body.title === undefined) ? await get(uid, source) : null;
  const tags = parseTags(body.tags === undefined ? previous?.tags : body.tags);
  const title = (body.title === undefined ? previous?.title : body.title)?.trim() || null;
  const searchableTitle = [body.source_title, title].filter(Boolean).join('\n');
  if (body.version === 0) {
    try { await pool.execute('INSERT INTO user_notebook (user_uid, source_key, source_title, source_url, markdown, search_text, search_tags, tags, title, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))', [uid, source, body.source_title, url, body.markdown, ...searchFields(searchableTitle, body.markdown, tags), JSON.stringify(tags), title]); }
    catch (err) { if (hasDatabaseCode(err, 'ER_DUP_ENTRY')) throw createError(409, 'This note changed elsewhere. Reopen it before saving.'); throw err; }
  } else {
    const [result] = await pool.execute<ResultSetHeader>('UPDATE user_notebook SET markdown=?, source_title=?, source_url=?, search_text=?, search_tags=?, tags=?, title=?, version=version+1, updated_at=CURRENT_TIMESTAMP(3) WHERE user_uid=? AND source_key=? AND version=?', [body.markdown, body.source_title, url, ...searchFields(searchableTitle, body.markdown, tags), JSON.stringify(tags), title, uid, source, body.version]);
    if (!result.affectedRows) throw createError(409, 'This note changed elsewhere. Reopen it before saving.');
  }
  return get(uid, source);
}
async function remove(uid: string, source: string, version: number, _driveRevision?: string) {
  if (!Number.isInteger(version) || version < 1) throw createError(400, 'Invalid note version.');
  await ensureTable();
  const [result] = await pool.execute<ResultSetHeader>('DELETE FROM user_notebook WHERE user_uid=? AND source_key=? AND version=?', [uid, key(source), version]);
  if (!result.affectedRows) throw createError(409, 'This note changed elsewhere. Reopen it before deleting.');
}

export default {cards,ensureStarted,list,get,save,remove,storedTags, privatePreview, autoExpandDraft, expandedDraft, exportMarkdown, parseTags, normalizeSearch, key, sourceUrl, render, ensureTable};

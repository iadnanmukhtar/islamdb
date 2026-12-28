import { inlineImage, mediaIds, mediaUrl } from "../../../../shared/notebook-media.js";
import { linksToNote, matchingNoteTitles } from "../../../../shared/notebook-links.js";
import { load as parseHtml } from "cheerio";
import crypto from "crypto";
import createError from "http-errors";
import Notebook from "./UserNotebook.js";
import { parseFrontMatter } from "../../../frontMatter.js";
import Frontmatter from "./NotebookFrontmatter.js";
import type {
  Credentials,
  OAuth2Client as GoogleClient,
} from "google-auth-library";
import type { RowDataPacket } from "mysql2";
import { pool } from "../../../db.js";
type Fields = Record<string, unknown>;
interface NoteInput extends Fields {
  markdown?: string;
  source_key?: unknown;
  title?: unknown;
}
type Note = ReturnType<typeof validate> & {
  created_at?: string | null;
  updated_at?: string | null;
  needsChecksum?: boolean;
  content_checksum?: string;
};
type SavedNote = Note &
  ReturnType<typeof Notebook.privatePreview> & {
    version: string;
    revision: string;
    updated_at: string;
    _id: string;
    _etag?: string;
  };
interface DriveFile {
  id: string;
  name: string;
  parents?: string[];
  trashed?: boolean;
  mimeType: string;
  version: string;
  createdTime: string;
  modifiedTime: string;
  modifiedDate?: string;
  etag?: string;
  appProperties?: Record<string, string>;
}
interface Page {
  incompleteSearch?: boolean;
  files: DriveFile[];
  nextPageToken?: string;
}
type UploadTarget = {
  _etag?: string;
  _importName?: string;
  _appProperties?: Record<string, string>;
};
function statusCode(err: unknown) {
  return typeof err === "object" && err && "status" in err
    ? Number(err.status)
    : 0;
}

import googleAuthLibrary from "google-auth-library";
import notebookWiki from "./NotebookWiki.js";
import debugModule from "../../reader/services/Debug.js";
import notebookReferences from "./NotebookReferences.js";
import model from "../../library/services/Model.js";
import notebookIntro from "./NotebookIntro.js";
import admZip from "adm-zip";
import runtime from "../../../runtime.js";

const { OAuth2Client } = googleAuthLibrary;

const { normalizeTitle } = notebookWiki;
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER = "application/vnd.google-apps.folder";
const FIELDS =
  "id,name,mimeType,trashed,parents,appProperties,version,createdTime,modifiedTime,size";
const discoveryJobs = new Map<string, Promise<void>>();
const scans = new Map<string, Promise<{notes: SavedNote[]; skipped: number}>>();
const canImport = (file: DriveFile) =>
  /\.md$/i.test(file.name || "") && !file.mimeType?.startsWith("application/vnd.google-apps.");
const debug = debugModule("hadithdb:NotebookDrive");
const sourceHash = (source: string) =>
  crypto.createHash("sha256").update(source).digest("hex");
const conflict = () =>
  createError(409, "This note changed elsewhere. Reopen it before saving.");
const unstableRead = () =>
  createError(
    503,
    "Google Drive is still updating this note. Your draft is preserved; try saving again.",
  );
// Drive's version also advances for metadata-only work after an upload.
// Compare editable note content, while retaining If-Match for the actual write.
const revision = (note: Note) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify([
        note.source_key,
        note.source_title,
        note.source_url,
        note.title,
        note.tags,
        note.markdown,
        ...(note.attachments?.length ? [note.attachments] : []),
        ...(note.links_explicit ? [true] : []),
      ]),
    )
    .digest("hex");
const connectionError = () =>
  createError(428, "Connect Google Drive to use your notebook.", {
    code: "DRIVE_CONNECT",
  });
// Do not pass credentials through runtime.query, which can log SQL statements.
async function sql(statement: string, values: unknown[] = []) {
  return (await pool.query<RowDataPacket[]>(statement, values))[0];
}
function config() {
  const google = runtime.settings?.google || {};
  return {
    clientId:
      process.env.GOOGLE_DRIVE_CLIENT_ID || google.clientId || google.client_id,
    clientSecret:
      process.env.GOOGLE_DRIVE_CLIENT_SECRET ||
      google.clientSecret ||
      google.client_secret,
    key: process.env.NOTEBOOK_DRIVE_TOKEN_KEY || google.driveTokenKey,
  };
}
function configured() {
  const c = config();
  return !!(
    c.clientId &&
    c.clientSecret &&
    c.key &&
    Buffer.from(c.key, "base64").length === 32
  );
}
function requireConfig() {
  if (!configured())
    throw createError(
      503,
      "Google Drive storage is not configured yet. Existing notes are preserved.",
      { code: "DRIVE_SETUP" },
    );
}
function encrypt(uid: string, value: Credentials) {
  const iv = crypto.randomBytes(12),
    cipher = crypto.createCipheriv(
      "aes-256-gcm",
      Buffer.from(config().key, "base64"),
      iv,
    );
  cipher.setAAD(Buffer.from(uid));
  const data = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decrypt(uid: string, value: string): Credentials {
  const bytes = Buffer.from(value, "base64"),
    decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      Buffer.from(config().key, "base64"),
      bytes.subarray(0, 12),
    );
  decipher.setAAD(Buffer.from(uid));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      decipher.update(bytes.subarray(28)),
      decipher.final(),
    ]).toString("utf8"),
  );
}
let ready: Promise<void> | null;
function ensureTable() {
  if (!ready)
    ready = (async () => {
      await sql(`CREATE TABLE IF NOT EXISTS user_notebook_drive (
      user_uid VARCHAR(128) COLLATE utf8mb4_bin PRIMARY KEY,
      google_sub VARCHAR(128) COLLATE utf8mb4_bin NULL,
      token_cipher MEDIUMTEXT NULL,
      folder_id VARCHAR(128) NULL,
      migrated TINYINT NOT NULL DEFAULT 0
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await sql(`CREATE TABLE IF NOT EXISTS user_notebook_drive_files (
      user_uid VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
      source_key VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
      file_id VARCHAR(128) NOT NULL,
      PRIMARY KEY(user_uid, source_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await sql(`CREATE TABLE IF NOT EXISTS user_notebook_attachments (
      user_uid VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
      source_key VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
      target_key VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
      PRIMARY KEY(user_uid, source_key, target_key),
      KEY notebook_attachment_target(user_uid, target_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await sql(`CREATE TABLE IF NOT EXISTS user_notebook_link_modes (
      user_uid VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
      source_key VARCHAR(191) COLLATE utf8mb4_bin NOT NULL,
      PRIMARY KEY(user_uid, source_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await sql(`CREATE TABLE IF NOT EXISTS user_notebook_media_cleanup (
        user_uid VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
        file_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
        trashed TINYINT NOT NULL DEFAULT 0,
        PRIMARY KEY(user_uid,file_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      await sql(`CREATE TABLE IF NOT EXISTS user_notebook_creations (
      user_uid VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
      file_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
      recorded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY(user_uid, file_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  return ready;
}
// Drive remains authoritative; this owner-scoped index avoids reading every
// note's content each time a reading page asks which items have notes.
async function indexAttachments(
  uid: string,
  note: Pick<Note, "source_key" | "attachments" | "links_explicit">,
) {
  const targets = (note.attachments || []).map((entry) => entry.source_key);
  for (const target of targets)
    await sql(
      "INSERT IGNORE INTO user_notebook_attachments (user_uid, source_key, target_key) VALUES (?, ?, ?)",
      [uid, note.source_key, target],
    );
  await sql(
    "DELETE FROM user_notebook_attachments WHERE user_uid=? AND source_key=?" +
      (targets.length ? " AND target_key NOT IN (?)" : ""),
    targets.length ? [uid, note.source_key, targets] : [uid, note.source_key],
  );
  if (note.links_explicit)
    await sql(
      "INSERT IGNORE INTO user_notebook_link_modes (user_uid, source_key) VALUES (?, ?)",
      [uid, note.source_key],
    );
}
async function attachedNotes(store: Store, targets: string[]) {
  const rows = await sql(
    "SELECT DISTINCT source_key FROM user_notebook_attachments WHERE user_uid=? AND target_key IN (?)",
    [store.uid, targets],
  );
  const notes = [];
  for (const row of rows) {
    try {
      const note = await store.get(row.source_key);
      if (
        note &&
        note.attachments?.some((entry) => targets.includes(entry.source_key))
      )
        notes.push(note);
    } catch (err) {
      if (statusCode(err) !== 404) throw err;
    }
  }
  return notes;
}
async function recordCreation(uid: string, fileId: string) {
  await ensureTable();
  // Drive IDs identify creations, so retries/edits cannot increment the total.
  await sql(
    "INSERT IGNORE INTO user_notebook_creations (user_uid, file_id) VALUES (?, ?)",
    [uid, fileId],
  );
}
async function creationCount(uid: string) {
  await ensureTable();
  return Number(
    (
      await sql(
        "SELECT COUNT(*) AS lifetime_created FROM user_notebook_creations WHERE user_uid=?",
        [uid],
      )
    )[0].lifetime_created,
  );
}
async function stats(uid: string) {
  await ensureTable();
  const pending = await sql(
    `SELECT f.source_key, f.file_id FROM user_notebook_drive_files f
    LEFT JOIN user_notebook_creations c ON c.user_uid=f.user_uid AND c.file_id=f.file_id
    WHERE f.user_uid=? AND c.file_id IS NULL`,
    [uid],
  );
  let backfillIncomplete = false;
  if (pending.length) {
    try {
      const store = await clientFor(uid);
      for (let i = 0; i < pending.length; i += 5) {
        await Promise.all(
          pending.slice(i, i + 5).map(async (entry) => {
            try {
              const file = (
                await store.request(`drive/v3/files/${entry.file_id}`, {
                  params: { fields: "id,mimeType,appProperties" },
                })
              ).data;
              // Include trashed notes, but never count an ID reserved by a failed save.
              if (
                file.mimeType === "text/markdown" &&
                file.appProperties?.source_hash === sourceHash(entry.source_key)
              )
                await recordCreation(uid, entry.file_id);
              else backfillIncomplete = true;
            } catch (err) {
              if (statusCode(err) !== 404) throw err;
              backfillIncomplete = true;
            }
          }),
        );
      }
    } catch (err) {
      if (![428, 503].includes(statusCode(err))) throw err;
      backfillIncomplete = true;
    }
  }
  return {
    lifetime_created: await creationCount(uid),
    backfill_incomplete: backfillIncomplete,
  };
}
async function row(uid: string) {
  await ensureTable();
  return (
    await sql("SELECT * FROM user_notebook_drive WHERE user_uid=?", [uid])
  )[0];
}
async function locked<T>(uid: string, operation: () => Promise<T>, scope: "drive" | "media" = "drive") {
  const connection = await pool.getConnection();
  const name =
    `notebook-${scope}:` +
    crypto.createHash("sha256").update(uid).digest("hex").slice(0, 40);
  let acquired = false;
  try {
    acquired =
      (
        await connection.query<RowDataPacket[]>(
          "SELECT GET_LOCK(?, 5) AS acquired",
          [name],
        )
      )[0][0].acquired === 1;
    if (!acquired)
      throw createError(
        503,
        "Another notebook operation is in progress. Please retry.",
      );
    return await operation();
  } finally {
    // A broken connection must not be returned to the pool with an advisory lock.
    try {
      if (acquired) await connection.query("SELECT RELEASE_LOCK(?)", [name]);
      connection.release();
    } catch (_) {
      connection.destroy();
    }
  }
}
async function connectionStatus(uid: string) {
  if (!configured())
    return { configured: false, connected: false, migrated: false };
  const record = await row(uid);
  const google = runtime.settings?.google || {};
  const pickerKey =
    google.apiKey || process.env.GOOGLE_PICKER_API_KEY || google.pickerApiKey;
  const pickerAppId =
    google.projectNumber ||
    process.env.GOOGLE_PICKER_APP_ID ||
    google.pickerAppId;
  const scopes = record?.token_cipher
    ? (decrypt(uid, record.token_cipher).scope || "").split(" ")
    : [];
  return {
    configured: true,
    clientId: config().clientId,
    connected: !!record?.token_cipher,
    migrated: !!record?.migrated,
    scope: SCOPE,
    needsDriveAccess:
      !!record?.token_cipher &&
      (!scopes.includes(SCOPE) ||
        scopes.includes("https://www.googleapis.com/auth/drive") ||
        scopes.includes("https://www.googleapis.com/auth/drive.readonly")),
    ...(pickerKey && pickerAppId
      ? { picker: { apiKey: pickerKey, appId: String(pickerAppId) } }
      : {}),
    googleAccount: record?.google_sub,
    folderId: record?.folder_id,
    folderUrl: record?.folder_id
      ? `https://drive.google.com/drive/folders/${record.folder_id}`
      : null,
  };
}
async function connect(
  user: { uid: string; provider?: string | null },
  code: unknown,
  origin: string,
) {
  requireConfig();
  if (typeof code !== "string" || !code || code.length > 4096)
    throw createError(400, "Invalid authorization code.");
  await ensureTable();
  return locked(user.uid, async () => {
    const { clientId, clientSecret } = config();
    const client = new OAuth2Client(clientId, clientSecret, origin);
    let tokens, identity;
    try {
      ({ tokens } = await client.getToken(code));
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token || "",
        audience: clientId,
      });
      identity = ticket.getPayload();
    } catch (_) {
      throw createError(
        400,
        "Could not authorize Google Drive. Please connect again.",
      );
    }
    if (!identity?.sub || !tokens.scope?.split(" ").includes(SCOPE))
      throw createError(
        403,
        "Allow access to the Google Drive files you use with your notebook.",
      );
    const record = await row(user.uid);
    // Google login users must use their signed-in identity; other logins bind once.
    if (
      (user.provider === "google.com" && identity.sub !== user.uid) ||
      (record?.google_sub && identity.sub !== record.google_sub)
    )
      throw createError(
        403,
        "Choose the Google account already associated with this notebook.",
      );
    const previous = record?.token_cipher
      ? decrypt(user.uid, record.token_cipher)
      : {};
    tokens.refresh_token ||= previous.refresh_token;
    if (!tokens.refresh_token)
      throw createError(
        400,
        "Google did not grant ongoing access. Remove the app from Google account permissions, then connect again.",
      );
    await sql(
      `INSERT INTO user_notebook_drive (user_uid, google_sub, token_cipher) VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE google_sub=VALUES(google_sub), token_cipher=VALUES(token_cipher)`,
      [user.uid, identity.sub, encrypt(user.uid, tokens)],
    );
    return connectionStatus(user.uid);
  });
}
async function disconnect(uid: string) {
  requireConfig();
  await ensureTable();
  await locked(uid, () =>
    sql("UPDATE user_notebook_drive SET token_cipher=NULL WHERE user_uid=?", [
      uid,
    ]),
  );
  // Retain identity and file mappings, so reconnection cannot switch or duplicate notebooks.
}
async function clientFor(uid: string, allowMigration = false) {
  requireConfig();
  const record = await row(uid);
  if (!record?.token_cipher) throw connectionError();
  if (!allowMigration && !record.migrated)
    throw createError(
      428,
      "Finish moving your existing notes to Google Drive.",
      { code: "DRIVE_MIGRATE" },
    );
  const { clientId, clientSecret } = config();
  const client = new OAuth2Client(clientId, clientSecret);
  client.setCredentials(decrypt(uid, record.token_cipher));
  // The refresh token is stable. Access tokens are request-local and never sent to the browser.
  return new Store(uid, record, client);
}
function attachments(value: unknown = []) {
  if (!Array.isArray(value) || value.length > 100)
    throw createError(400, "Attach up to 100 items per note.");
  const entries = new Map<
    string,
    { source_key: string; source_title: string; source_url: string }
  >();
  for (const entry of value) {
    const source = Notebook.key(entry?.source_key);
    if (source.startsWith("general"))
      throw createError(400, "Choose a reading item to attach.");
    if (
      typeof entry.source_title !== "string" ||
      !entry.source_title.trim() ||
      entry.source_title.length > 500
    )
      throw createError(400, "Invalid attachment title.");
    entries.set(source, {
      source_key: source,
      source_title: entry.source_title,
      source_url: Notebook.sourceUrl(entry.source_url),
    });
  }
  const result = [...entries.values()];
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > 24000)
    throw createError(
      400,
      "Attachment details are too large. Use fewer items.",
    );
  return result;
}
function validate(body: NoteInput, previous: Partial<NoteInput> = {}) {
  const source = Notebook.key(body.source_key);
  if (source === "general" || source.startsWith("general:"))
    body = { ...body, source_title: "General note", source_url: "/notebook" };
  const title = body.title === undefined ? previous.title || null : body.title;
  if (title !== null && (typeof title !== "string" || title.length > 500))
    throw createError(400, "Titles can contain up to 500 characters.");
  if (
    typeof body.markdown !== "string" ||
    (!body.markdown.trim() && !title?.trim())
  )
    throw createError(400, "Write a note before saving.");
  if (
    typeof body.source_title !== "string" ||
    !body.source_title.trim() ||
    body.source_title.length > 500
  )
    throw createError(400, "Invalid source title.");
  return {
    source_key: source,
    source_title: body.source_title,
    source_url: Notebook.sourceUrl(body.source_url),
    attachments: attachments(
      body.attachments === undefined ? previous.attachments : body.attachments,
    ),
    ...(body.links_explicit || previous.links_explicit
      ? { links_explicit: true }
      : {}),
    title: title?.trim() || null,
    tags: Notebook.parseTags(
      body.tags === undefined ? previous.tags : body.tags,
    ),
    markdown: body.markdown,
  };
}
async function prepareFrontmatter(body: NoteInput, previous: Partial<Note>) {
  const data = Frontmatter.parse(body.markdown || "");
  Frontmatter.assertEditable(data.attributes);
  data.attributes = Frontmatter.linkFields(data.attributes);
  // A changed control wins; otherwise a YAML edit updates that control.
  const titleChanged =
    previous.source_key &&
    body.title !== undefined &&
    body.title !== previous.title;
  const tagsChanged =
    previous.source_key &&
    body.tags !== undefined &&
    JSON.stringify(Notebook.parseTags(body.tags)) !==
      JSON.stringify(previous.tags || []);
  const editable = { ...body };
  if (!titleChanged)
    editable.title = Frontmatter.resolveTitle(data.attributes, body.title, previous.title);
  if (!tagsChanged && Object.hasOwn(data.attributes, "tags"))
    editable.tags = data.attributes.tags;
  let note = validate(editable, previous);
  let priorFields: Fields = {};
  try {
    priorFields = Frontmatter.linkFields(
      Frontmatter.parse(previous.markdown || "").attributes,
    );
  } catch (_) {
    /* Only the incoming frontmatter must be valid to repair a saved note. */
  }
  if (body.attachment_edit === true) {
    note.markdown = Frontmatter.withAttachments(
      note.markdown,
      Frontmatter.attachmentValues(note.attachments),
    );
  } else if (Object.hasOwn(data.attributes, "links")) {
    const values = data.attributes.links;
    if (!Array.isArray(values) || values.length > 100)
      throw createError(
        400,
        "Frontmatter links must be a list of up to 100 references.",
      );
    const resolved = [];
    for (const value of values) {
      if (typeof value !== "string") {
        resolved.push(...attachments([value]));
        continue;
      }
      const ref = notebookReferences.reference(value.trim());
      if (/^quran:.*-/.test(ref))
        throw createError(400, "Use individual ayahs in links.");
      let item;
      try {
        item = await model.Item.itemFromRef(ref);
      } catch (err) {
        if (err instanceof ReferenceError)
          throw createError(400, `Linked item ${ref} was not found.`);
        throw err;
      }
      if (
        !item ||
        String(item.ref).toLowerCase() !== ref ||
        !Number.isSafeInteger(Number(item.id)) ||
        Number(item.id) < 1
      )
        throw createError(400, `Linked item ${ref} was not found.`);
      resolved.push({
        source_key: `item:${item.id}`,
        source_title: ref,
        source_url: `/${ref}`,
      });
    }
    // Notebook YAML stored only additional links. Preserve the original link
    // when that old list is saved unchanged; explicit edits manage the full list.
    const unchangedNotebook =
      previous.source_key &&
      !previous.links_explicit &&
      !body.links_edited &&
      JSON.stringify(priorFields.links) === JSON.stringify(values);
    note.attachments = attachments(
      unchangedNotebook
        ? Frontmatter.linkedItems({
            ...note,
            attachments: resolved,
            links_explicit: false,
          })
        : resolved,
    );
  } else if (Object.hasOwn(priorFields, "links")) {
    note.attachments = [];
  } else {
    note.attachments = attachments(Frontmatter.linkedItems(note));
  }
  note.links_explicit = true;
  if (Frontmatter.parse(note.markdown).header)
    note.markdown = Frontmatter.withMetadata(note.markdown, {
      title: note.title,
      tags: note.tags,
      links: Frontmatter.attachmentValues(note.attachments),
    });
  return validate(note);
}
function encode(note: Note) {
  const { markdown, title, tags, needsChecksum, ...metadata } = note;
  const custom = Frontmatter.parse(markdown);
  // Never accept a caller-supplied checksum for new content.
  delete metadata.content_checksum;
  (metadata as Fields).cksum = revision(note);
  if (custom.header) {
    // A single portable YAML header: custom fields plus one reserved app field.
    Object.assign(metadata, { editor_frontmatter: true, title, tags });
    const internal = `hadithunlocked: ${JSON.stringify(metadata)}${custom.eol}`;
    return `---${custom.eol}${custom.raw}${internal}${custom.header.slice(3 + custom.eol.length + custom.raw.length)}${custom.body}`;
  }
  return `---\ntitle: ${JSON.stringify(title || null)}\ntags: ${JSON.stringify(tags || [])}\n${note.links_explicit ? `links: ${JSON.stringify(Frontmatter.attachmentValues(note.attachments || []))}\n` : ""}hadithunlocked: ${JSON.stringify(metadata)}\n---\n${markdown}`;
}
function decode(text: unknown, source: string) {
  if (typeof text !== "string") throw createError(422, "Invalid Markdown.");
  let parsed;
  try {
    parsed = parseFrontMatter<{
      hadithunlocked?: NoteInput & { created_at?: string };
      title?: unknown;
      tags?: unknown;
    }>(text);
  } catch (_) {
    throw createError(
      422,
      "The Drive note has invalid metadata. Restore its metadata before editing.",
    );
  }
  const metadata = parsed.attributes?.hadithunlocked;
  if (!metadata || metadata.source_key !== source)
    throw createError(
      422,
      "The Drive note identity is missing or changed. Restore its metadata before editing.",
    );
  const header = text.match(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/);
  if (!header) throw createError(422, "The Drive note has invalid metadata.");
  // front-matter trims leading blank lines in body; preserve the exact user's Markdown.
  const editable = metadata.editor_frontmatter
    ? text.replace(/^hadithunlocked: [^\r\n]*(?:\r?\n)/m, "")
    : text.slice(header[0].length);
  const note = validate({
    ...metadata,
    title: metadata.editor_frontmatter
      ? metadata.title
      : parsed.attributes.title,
    tags: metadata.editor_frontmatter ? metadata.tags : parsed.attributes.tags,
    markdown: editable,
  });
  const checksum =
    metadata.cksum !== undefined ? metadata.cksum : metadata.content_checksum;
  if (
    checksum !== undefined &&
    (typeof checksum !== "string" || !/^[a-f0-9]{64}$/.test(checksum))
  )
    throw createError(422, "The Drive note has an invalid content checksum.");
  // A different Markdown editor may leave the original app metadata intact.
  // Compare the actual content before acknowledging a retry or permitting a write.
  const current = revision(note);
  return {
    ...note,
    needsChecksum: metadata.cksum !== current,
    revision: current,
    created_at: metadata.created_at || null,
  };
}
function filename(note: Pick<Note, "title" | "source_title" | "source_key">) {
  return `${
    (note.title || note.source_title)
      .replace(/[^\p{L}\p{N} _-]/gu, "-")
      .slice(0, 80)
      .trim() || "Note"
  } (${note.source_key.replace(/:/g, "-")}).md`;
}
// Keep only normalized titles, scoped to the owner, root and exact Drive revision.
const titles = new Map<string, string>();
class Store {
  constructor(
    readonly uid: string,
    readonly record: RowDataPacket,
    private readonly client: GoogleClient,
  ) {}
  async request<T = DriveFile>(
    path: string,
    options: Parameters<GoogleClient["request"]>[0] = {},
  ) {
    try {
      return await this.client.request<T>({
        url: `https://www.googleapis.com/${path}`,
        timeout: 20000,
        retry: false,
        ...options,
      });
    } catch (err) {
      const response = (
        err as {
          response?: { status?: number; data?: { error?: unknown } };
        } | null
      )?.response;
      const status = response?.status,
        reason = response?.data?.error;
      if (status === 401 || reason === "invalid_grant") {
        await sql(
          "UPDATE user_notebook_drive SET token_cipher=NULL WHERE user_uid=? AND token_cipher=?",
          [this.uid, this.record.token_cipher],
        );
        throw connectionError();
      }
      if (status === 404)
        throw createError(
          404,
          "The note or folder is missing from Google Drive. Restore it in Drive and retry.",
        );
      if (status === 409 || status === 412) throw conflict();
      if (status === 403)
        throw createError(
          503,
          "Google Drive access is unavailable. Check permissions, storage space, and whether the Drive API is enabled.",
        );
      if (status === 429)
        throw createError(503, "Google Drive is busy. Please retry shortly.");
      throw createError(
        503,
        "Could not reach Google Drive. Your changes have not been confirmed saved. Please retry.",
      );
    }
  }
  async generateId() {
    return (
      await this.request<{ ids: string[] }>("drive/v3/files/generateIds", {
        params: { count: 1, space: "drive", type: "files" },
      })
    ).data.ids[0];
  }
  async folder() {
    const id = this.record.folder_id;
    if (!id)
      throw createError(428, "Finish setting up your Google Drive notebook.", {
        code: "DRIVE_MIGRATE",
      });
    const file = (
      await this.request(`drive/v3/files/${id}`, {
        params: { fields: "id,mimeType,trashed" },
      })
    ).data;
    if (file.trashed || file.mimeType !== FOLDER)
      throw createError(
        409,
        "Restore the Hadith Unlocked folder in Google Drive to continue.",
      );
    return id;
  }
  async ensureFolder() {
    if (!this.record.folder_id) {
      this.record.folder_id = await this.generateId();
      await sql("UPDATE user_notebook_drive SET folder_id=? WHERE user_uid=?", [
        this.record.folder_id,
        this.uid,
      ]);
    }
    try {
      return await this.folder();
    } catch (err) {
      if (statusCode(err) !== 404) throw err;
    }
    await this.request("drive/v3/files", {
      method: "POST",
      data: {
        id: this.record.folder_id,
        name: "Hadith Unlocked",
        mimeType: FOLDER,
        appProperties: { application: "hadithunlocked" },
      },
    });
    return this.record.folder_id;
  }
  async uploadMedia(name: string, mimeType: string, bytes: Buffer) {
    const root = await this.folder();
    const findFolder = async () => (await this.request<Page>("drive/v3/files", {params: {
      q: `'${root}' in parents and trashed=false and mimeType='${FOLDER}' and name='attachments'`,
      fields: "files(id)", orderBy: "createdTime", pageSize: 1
    }})).data.files[0]?.id;
    // Serialize only first-time creation. Uploads do not mutate existing notes.
    const folder = await findFolder() || await locked(this.uid, async () =>
      await findFolder() || (await this.request("drive/v3/files", {
      method: "POST", data: {name: "attachments", parents: [root], mimeType: FOLDER}
      })).data.id, "media");
    const boundary = "notebook_" + crypto.randomUUID();
    const metadata = {name, mimeType, parents: [folder], appProperties: {notebook_media_root: root, notebook_media_folder: folder}};
    const uploaded = await this.request("upload/drive/v3/files", {
      method: "POST", params: {uploadType: "multipart", fields: "id"},
      headers: {"Content-Type": "multipart/related; boundary=" + boundary},
      data: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)])
    });
    return {url: mediaUrl(uploaded.data.id), image: inlineImage.test(mimeType)};
  }
  async managedMedia(id: string) {
    if (!/^[\w-]{1,128}$/.test(id)) throw createError(400, "Invalid attachment.");
    const file = (await this.request(`drive/v3/files/${id}`, {params: {fields: "id,mimeType,appProperties,trashed,parents"}})).data;
    if (!this.record.folder_id || file.appProperties?.notebook_media_root !== this.record.folder_id ||
        (!file.trashed && !file.parents?.includes(file.appProperties?.notebook_media_folder || "")))
      throw createError(404, "Attachment not found.");
    return file;
  }
  async image(id: string) {
    const file = await this.managedMedia(id);
    if (file.trashed || !inlineImage.test(file.mimeType)) throw createError(404, "Image unavailable.");
    const response = await this.request<ArrayBuffer>(`drive/v3/files/${id}`, {params: {alt: "media"}, responseType: "arraybuffer"});
    return {bytes: Buffer.from(response.data), mimeType: file.mimeType};
  }
  async queueMedia(ids: Set<string>) {
    const rows = [...ids].filter(id => /^[\w-]{1,128}$/.test(id)).map(id => [this.uid, id]);
    if (rows.length) await sql("INSERT IGNORE INTO user_notebook_media_cleanup(user_uid,file_id) VALUES ?", [rows]);
  }
  // Check the underlying Markdown, including files that have not been imported.
  // Use the just-committed text for the current note because Drive reads can lag a write.
  async findMediaReferences(source: string, referenced: Set<string>, candidates: string[]) {
    const currentId = source && await this.mapping(source);
    let pageToken: string | undefined;
    do {
      const page: Page = (await this.request<Page>("drive/v3/files", {params: {
        q: `'${this.record.folder_id}' in parents and trashed=false`,
        fields: "nextPageToken,files(id,name,mimeType)", pageSize: 1000, pageToken
      }})).data;
      const notes = page.files.filter(file => file.id !== currentId && !file.mimeType.startsWith("application/vnd.google-apps.") &&
        (file.mimeType === "text/markdown" || /\.md$/i.test(file.name)));
      for (let start = 0; start < notes.length; start += 5) {
        if (candidates.every(id => referenced.has(id))) return;
        await Promise.all(notes.slice(start, start + 5).map(async file => {
          const result = await this.request<string>(`drive/v3/files/${file.id}`, {params: {alt: "media"}, responseType: "text"});
          for (const id of mediaIds(result.data)) referenced.add(id);
        }));
      }
      pageToken = page.nextPageToken;
    } while (pageToken);
  }
  async reconcileMedia(source: string, markdown: string) {
    const referenced = mediaIds(markdown);
    const candidates = await sql(
      "SELECT file_id,trashed FROM user_notebook_media_cleanup WHERE user_uid=? AND (trashed=0" +
        (referenced.size ? " OR file_id IN (?)" : "") + ")",
      [this.uid, ...(referenced.size ? [[...referenced]] : [])]
    );
    const missing = candidates.map(row => row.file_id).filter(id => !referenced.has(id));
    if (missing.length) await this.findMediaReferences(source, referenced, missing);
    for (const row of candidates) {
      const trash = !referenced.has(row.file_id);
      try {
        const file = await this.managedMedia(row.file_id);
        if (Boolean(file.trashed) !== trash && (trash || row.trashed))
          await this.request(`drive/v3/files/${file.id}`, {method: "PATCH", data: {trashed: trash}});
        if (trash) {
          await sql("UPDATE user_notebook_media_cleanup SET trashed=1 WHERE user_uid=? AND file_id=?", [this.uid,row.file_id]);
          continue;
        }
      } catch (error) { if (statusCode(error) !== 404) throw error; }
      await sql("DELETE FROM user_notebook_media_cleanup WHERE user_uid=? AND file_id=?", [this.uid,row.file_id]);
    }
  }
  async mapping(source: string): Promise<string | undefined> {
    return (
      await sql(
        "SELECT file_id FROM user_notebook_drive_files WHERE user_uid=? AND source_key=?",
        [this.uid, source],
      )
    )[0]?.file_id;
  }
  async reserve(source: string) {
    let id = await this.mapping(source);
    if (!id) {
      id = await this.generateId();
      await sql(
        "INSERT INTO user_notebook_drive_files (user_uid,source_key,file_id) VALUES (?,?,?)",
        [this.uid, source, id],
      );
    }
    return id;
  }
  async read(
    id: string,
    source: string,
    attempt = 0,
  ): Promise<SavedNote | null> {
    const response = await this.request(`drive/v3/files/${id}`, {
      params: { fields: FIELDS },
    });
    const file = response.data;
    if (file.trashed) return null;
    if (
      !file.parents?.includes(this.record.folder_id) ||
      file.appProperties?.source_hash !== sourceHash(source) ||
      file.mimeType !== "text/markdown"
    )
      throw createError(
        409,
        "The Drive note was moved or its identity changed. Restore it before editing.",
      );
    const content = await this.request<string>(`drive/v3/files/${id}`, {
      params: { alt: "media" },
      responseType: "text",
    });
    // Metadata before and after the body must describe the same revision.
    // v3 omits ETags and ignores If-Match. Use v2's revision marker and
    // conditional mutation endpoints to protect edits made outside this app.
    const check = await this.request(`drive/v2/files/${id}`, {
      params: { fields: "version,etag" },
    });
    if (file.version !== check.data.version) {
      // Drive can advance metadata again just after a completed upload.
      // Re-read the whole snapshot rather than attach a newer ETag to old text.
      if (attempt < 2) return this.read(id, source, attempt + 1);
      throw unstableRead();
    }
    let note;
    try {
      note = decode(content.data, source);
    } catch (err) {
      if (statusCode(err)) throw err;
      throw createError(422, "The Drive note has unreadable metadata.");
    }
    this.rememberTitle({...note, _id: id, version: file.version});
    const etag = check.data.etag;
    return {
      ...note,
      version: file.version,
      updated_at: file.modifiedTime,
      created_at: note.created_at || file.createdTime,
      ...Notebook.privatePreview(note.markdown, note.tags),
      _etag: etag,
      _id: id,
    };
  }
  async get(source: string) {
    Notebook.key(source);
    await this.folder();
    const id = await this.mapping(source);
    return id ? this.read(id, source) : null;
  }
  // Called under the write lock. Recheck mappings and file identity here even
  // when background discovery observed the file before a concurrent save.
  async discover(selectedIds: string[]) {
    const known = await sql(
      "SELECT source_key,file_id FROM user_notebook_drive_files WHERE user_uid=?",
      [this.uid],
    );
    const knownIds = new Set(known.map(entry => entry.file_id));
    const sources = new Set(known.map(entry => entry.source_key));
    const files = await Promise.all(selectedIds.map(async id =>
      (await this.request(`drive/v3/files/${id}`, {params: {fields: FIELDS}})).data));
    // Validate every selected file before writing any of them. Picker metadata is untrusted.
    if (files.some(file => file.trashed || !file.parents?.includes(this.record.folder_id) || !canImport(file)))
      throw createError(400, "Choose Markdown (.md) files from your Hadith Unlocked folder.");
    for (const file of files) {
      if (!knownIds.has(file.id)) await this.importDiscoveredFile(file, sources);
    }
  }
  async importDiscoveredFile(file: DriveFile, sources: Set<string>) {
    const text = (
      await this.request<string>(`drive/v3/files/${file.id}`, {
        params: { alt: "media" },
        responseType: "text",
      })
    ).data;
    const check = (
      await this.request(`drive/v2/files/${file.id}`, {
        params: { fields: "version,etag" },
      })
    ).data;
    if (file.version !== check.version || !check.etag) throw unstableRead();
    const parsed = Frontmatter.parse(text, true);
    const attributes = { ...parsed.attributes };
    const metadata = attributes.hadithunlocked as
      (NoteInput & { source_key?: string; created_at?: string }) | undefined;
    delete attributes.hadithunlocked;
    // Preserve separate files as separate notes, even when their linked sources match.
    const digest = crypto
      .createHash("sha256")
      .update(this.uid + ":" + file.id)
      .digest("hex");
    let source = `general:${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}`;
    try {
      if (
        metadata?.source_key &&
        !sources.has(Notebook.key(metadata.source_key))
      )
        source = metadata.source_key;
    } catch (_) {
      /* Use file-specific identity. */
    }
    for (const field of [
      "source_key",
      "source_title",
      "source_url",
      "created_at",
      "updated_at",
      "cksum",
      "content_checksum",
      "editor_frontmatter",
    ])
      delete attributes[field];
    const title =
      attributes.title ?? metadata?.title ?? file.name.replace(/\.md$/i, "");
    const tags = attributes.tags ?? metadata?.tags ?? [];
    if (
      !Object.hasOwn(attributes, "links") &&
      !Object.hasOwn(attributes, "attachments") &&
      metadata?.attachments
    )
      attributes.links = Frontmatter.attachmentValues(
        attachments(metadata.attachments),
      );
    const markdown = Frontmatter.serialize(attributes, parsed.body);
    const note = {
      ...(await prepareFrontmatter(
        {
          source_key: source,
          source_title: metadata?.source_title || "General note",
          source_url: metadata?.source_url || "/notebook",
          title,
          tags,
          markdown,
        },
        {},
      )),
      created_at: metadata?.created_at || file.createdTime,
    };
    await this.upload(file.id, note, {
      _etag: check.etag,
      _importName: file.name,
      _appProperties: file.appProperties,
    });
    await sql(
      "INSERT INTO user_notebook_drive_files (user_uid,source_key,file_id) VALUES (?,?,?)",
      [this.uid, source, file.id],
    );
    await indexAttachments(this.uid, note);
    await recordCreation(this.uid, file.id);
    sources.add(source);
  }
  scheduleDiscovery(candidates?: string[]) {
    const key = `${this.uid}:${this.record.folder_id}`;
    const current = discoveryJobs.get(key);
    if (current) return current;
    // Defer work until the request has started loading its registered notes.
    // Share one job per owner/folder across list, tags, links and exports.
    const job = new Promise<void>((resolve) => setImmediate(resolve)).then(
      async () => {
        let cooldown = 60000;
        try {
          // Listing is read-only. Never make saves wait for a folder scan or a
          // whole batch of imports. Cards already have the candidate IDs.
          if (!candidates) {
            candidates = [];
            const mappings = await sql("SELECT file_id FROM user_notebook_drive_files WHERE user_uid=?", [this.uid]);
            const known = new Set(mappings.map(row => row.file_id));
            for await (const file of this.folderFiles(this.record.folder_id))
              if (!known.has(file.id) && canImport(file)) candidates.push(file.id);
          }
          for (const id of candidates) {
            try {
              await locked(this.uid, async () => {
                const store = await clientFor(this.uid);
                if (store.record.folder_id !== this.record.folder_id) return;
                await store.folder();
                await store.discover([id]);
              });
            } catch (error) {
              if (![400, 404, 422].includes(statusCode(error))) throw error;
            }
          }
        } catch (err) {
          cooldown = 10000;
          debug.error(
            `Background Drive discovery failed (status ${statusCode(err) || 500}); will retry.`,
          );
        } finally {
          const timer = setTimeout(() => {
            if (discoveryJobs.get(key) === job) discoveryJobs.delete(key);
          }, cooldown);
          timer.unref?.();
        }
      },
    );
    discoveryJobs.set(key, job);
    return job;
  }
  async *folderFiles(folder: string) {
    let pageToken: string | undefined;
    do {
      const page: Page = (await this.request<Page>("drive/v3/files", {params: {
        q: `'${folder}' in parents and trashed=false`,
        fields: "nextPageToken,incompleteSearch,files(id,name,version,mimeType,appProperties)",
        pageSize: 1000, pageToken,
      }})).data;
      if (page.incompleteSearch) throw createError(503, "Drive returned an incomplete notebook listing. Please retry.");
      yield* page.files;
      pageToken = page.nextPageToken;
    } while (pageToken);
  }

  titleKey(id: string, source: string, version: string) {
    return JSON.stringify([this.uid, this.record.folder_id, id, source, version]);
  }
  rememberTitle(note: Pick<SavedNote, "_id" | "source_key" | "version" | "title">) {
    if (!note.version) return;
    if (titles.size >= 10000) titles.delete(titles.keys().next().value!);
    titles.set(this.titleKey(note._id, note.source_key, note.version), normalizeTitle(note.title));
  }
  async hasOtherTitle(source: string, title: string) {
    const target = normalizeTitle(title);
    const versions = new Map<string, string>();
    for await (const file of this.folderFiles(this.record.folder_id)) {
      if (file.mimeType === "text/markdown") versions.set(file.id, file.version);
    }
    const mappings = await sql("SELECT source_key,file_id FROM user_notebook_drive_files WHERE user_uid=?", [this.uid]);
    // A listing can lag a write. Read missing mapped files directly.
    for (let i = 0; i < mappings.length; i += 5) {
      const matches = await Promise.all(mappings.slice(i, i + 5).map(async ({file_id, source_key}) => {
        if (source_key === source) return false;
        const version = versions.get(file_id);
        const cached = version && titles.get(this.titleKey(file_id, source_key, version));
        if (cached !== undefined) return cached === target;
        try {
          const note = await this.read(file_id, source_key);
          return !!note && normalizeTitle(note.title) === target;
        } catch (error) {
          if (statusCode(error) !== 404) throw error;
          return false;
        }
      }));
      if (matches.includes(true)) return true;
    }
    return false;
  }
  async cards(versions: Map<string, string>) {
    const folder = await this.folder();
    const candidates: string[] = [];
    const mappings = await sql("SELECT source_key,file_id FROM user_notebook_drive_files WHERE user_uid=?", [this.uid]);
    const sources = new Map<string, string>(mappings.map(row => [row.file_id, row.source_key]));
    const keys: string[] = [];
    const changed: { id: string; source: string }[] = [];
    const include = (file: DriveFile, source: string) => {
      if (file.mimeType !== "text/markdown" || file.appProperties?.source_hash !== sourceHash(source)) return;
      keys.push(source);
      if (versions.get(file.id) !== file.version) changed.push({id: file.id, source});
    };
    for await (const file of this.folderFiles(folder)) {
      const source = sources.get(file.id);
      if (!source) {
        if (canImport(file)) candidates.push(file.id);
        continue;
      }
      sources.delete(file.id);
      include(file, source);
    }
    // Drive folder listings can lag a successful upload. The client drops
    // missing keys and their history, so confirm omissions for its cached IDs.
    const missing = [...sources].filter(([id]) => versions.has(id));
    for (let i = 0; i < missing.length; i += 5) {
      await Promise.all(missing.slice(i, i + 5).map(async ([id, source]) => {
        try {
          const file = (await this.request(`drive/v3/files/${id}`, {params: {fields: FIELDS}})).data;
          if (!file.trashed && file.parents?.includes(folder)) include(file, source);
        } catch (error) {
          if (statusCode(error) !== 404) throw error;
        }
      }));
    }
    if (candidates.length) this.scheduleDiscovery(candidates);
    const notes = [];
    let skipped = 0;
    for (let i = 0; i < changed.length; i += 5) {
      const batch = await Promise.all(changed.slice(i, i + 5).map(async ({id, source}) => {
        try { return publicNote(await this.read(id, source)); }
        catch (error) {
          if (![400, 404, 409, 422].includes(statusCode(error))) throw error;
          skipped++;
          return null;
        }
      }));
      notes.push(...batch.filter(note => note !== null));
    }
    return {keys, notes: await notebookIntro.resolve(notes), skipped};
  }
  // Already-open clients can issue a burst of tags, backlinks and searches.
  // Share only the in-flight scan, never a completed result or an export.
  async overview() {
    const key = JSON.stringify([this.uid, this.record.folder_id, this.record.google_sub]);
    const pending = scans.get(key);
    if (pending) return pending;
    const partial = {skipped: 0};
    const scan = this.all(partial).then(notes => ({notes, skipped: partial.skipped}))
      .finally(() => scans.delete(key));
    scans.set(key, scan);
    return scan;
  }
  async all(partial?: { skipped?: number }) {
    if (partial) partial.skipped = 0;
    await this.folder();
    this.scheduleDiscovery();
    const mappings = await sql(
      "SELECT source_key,file_id FROM user_notebook_drive_files WHERE user_uid=?",
      [this.uid],
    );
    const notes: SavedNote[] = [];
    for (let i = 0; i < mappings.length; i += 5) {
      const batch = await Promise.all(
        mappings.slice(i, i + 5).map(async (entry) => {
          try {
            return await this.read(entry.file_id, entry.source_key);
          } catch (err) {
            if (statusCode(err) === 404) return null;
            if (!partial || ![400, 409, 422].includes(statusCode(err)))
              throw err;
            partial.skipped = (partial.skipped || 0) + 1;
            return null;
          }
        }),
      );
      notes.push(...batch.filter((note) => note !== null));
    }
    return notes;
  }
  async upload(
    id: string,
    note: Note,
    existing: UploadTarget | null,
    create = false,
  ) {
    if (!create && !existing?._etag)
      throw createError(
        503,
        "Google Drive did not provide a revision marker. Reopen the note before editing.",
      );
    const boundary = "notebook_" + crypto.randomBytes(16).toString("hex");
    const metadata = create
      ? {
          name: filename(note),
          mimeType: "text/markdown",
          appProperties: {
            source_hash: sourceHash(note.source_key),
            application: "hadithunlocked",
          },
          id,
          parents: [this.record.folder_id],
          ...(note.updated_at ? { modifiedTime: note.updated_at } : {}),
        }
      : {
          title: existing?._importName || filename(note),
          mimeType: "text/markdown",
          ...(existing?._importName
            ? {
                properties: Object.entries({
                  ...existing._appProperties,
                  source_hash: sourceHash(note.source_key),
                  application: "hadithunlocked",
                }).map(([key, value]) => ({
                  key,
                  value,
                  visibility: "PRIVATE",
                })),
              }
            : {}),
        };
    const data = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n${encode(note)}\r\n--${boundary}--`;
    const response = await this.request(
      create ? "upload/drive/v3/files" : `upload/drive/v2/files/${id}`,
      {
        method: create ? "POST" : "PUT",
        params: {
          uploadType: "multipart",
          fields: create
            ? "id,version,modifiedTime,createdTime"
            : "id,version,modifiedDate,createdDate",
        },
        headers: {
          "Content-Type": `multipart/related; boundary=${boundary}`,
          ...(!create ? { "If-Match": existing!._etag! } : {}),
        },
        data,
      },
    );
    return response.data;
  }
  async save(body: NoteInput) {
    const source = Notebook.key(body.source_key);
    if (!(
      body.version === 0 ||
      (typeof body.version === "string" && /^\d+$/.test(body.version))
    ))
      throw createError(400, "Invalid note version.");
    await this.folder();
    let previous = null;
    const id = await this.mapping(source);
    if (id) {
      try {
        previous = await this.read(id, source);
      } catch (err) {
        if (statusCode(err) !== 404 || body.version !== 0) throw err;
      }
    }
    const note = {
      ...(await prepareFrontmatter(body, previous || {})),
      created_at: previous?.created_at || new Date().toISOString(),
    };
    const kept = mediaIds(note.markdown);
    const removed = mediaIds(previous?.markdown || "");
    if (Array.isArray(body.removed_media)) for (const id of body.removed_media) {
      if (typeof id === "string") removed.add(id);
    }
    for (const id of kept) removed.delete(id);
    if (previous) {
      await recordCreation(this.uid, previous._id);
      // A retry after a successful upload with a lost response needs no rewrite.
      if (revision(note) === previous.revision && !previous.needsChecksum) {
        await indexAttachments(this.uid, previous);
        await this.queueMedia(removed);
        await this.reconcileMedia(source, note.markdown);
        return previous;
      }
      if (
        body.revision
          ? body.revision !== previous.revision
          : previous.version !== body.version
      )
        throw conflict();
    } else if (body.version !== 0) throw conflict();
    if (!note.title) throw createError(400, "Enter a title for this note.");
    if (/[\[\]|\r\n]/.test(note.title))
      throw createError(
        400,
        "Note titles cannot contain brackets, pipes, or line breaks.",
      );
    if (
      (!previous ||
        normalizeTitle(previous.title) !== normalizeTitle(note.title)) &&
      (await this.hasOtherTitle(source, note.title))
    )
      throw createError(
        409,
        "You already have a note with this title. Choose a different title.",
      );
    let fileId = id;
    if (!previous && id) {
      // A deleted file cannot reuse its ID. Reserve a fresh ID before writing.
      fileId = await this.generateId();
      await sql(
        "UPDATE user_notebook_drive_files SET file_id=? WHERE user_uid=? AND source_key=?",
        [fileId, this.uid, source],
      );
    }
    fileId ||= await this.reserve(source);
    await this.queueMedia(removed);
    let uploaded;
    for (let attempt = 0; ; ++attempt) {
      try {
        uploaded = await this.upload(fileId, note, previous, !previous);
        break;
      } catch (err) {
        if (!previous || statusCode(err) !== 409 || attempt >= 2) throw err;
        const fresh = await this.read(fileId, source);
        if (!fresh || fresh.revision !== previous.revision) throw conflict();
        // Only retry metadata drift; an actual content change remains a conflict.
        previous = fresh;
      }
    }
    // A successful upload is authoritative. A subsequent GET can lag behind it
    // or observe Drive's metadata churn, leaving the editor with an old revision.
    this.rememberTitle({...note, _id: fileId, version: uploaded.version});
    await recordCreation(this.uid, fileId);
    await indexAttachments(this.uid, note);
    await this.reconcileMedia(source, note.markdown);
    return {
      ...note,
      version: uploaded.version,
      revision: revision(note),
      needsChecksum: false,
      updated_at: uploaded.modifiedTime || uploaded.modifiedDate!,
      _id: fileId,
      ...Notebook.privatePreview(note.markdown, note.tags),
    };
  }
  async remove(source: string, version: unknown, contentRevision: unknown, draftMedia: unknown) {
    let note = await this.get(source);
    if (
      !note ||
      (contentRevision
        ? note.revision !== contentRevision
        : note.version !== version)
    )
      throw conflict();
    const removed = mediaIds(note.markdown);
    if (Array.isArray(draftMedia)) for (const id of draftMedia) if (typeof id === "string") removed.add(id);
    await this.queueMedia(removed);
    await recordCreation(this.uid, note._id);
    for (let attempt = 0; ; ++attempt) {
      if (!note._etag)
        throw createError(
          503,
          "Google Drive did not provide a revision marker. Reopen the note before deleting.",
        );
      try {
        await this.request(`drive/v2/files/${note._id}`, {
          method: "PATCH",
          headers: { "If-Match": note._etag },
          data: { labels: { trashed: true } },
        });
        await indexAttachments(this.uid, {
          source_key: source,
          attachments: [],
        });
        await this.reconcileMedia(source, "");
        return;
      } catch (err) {
        if (statusCode(err) !== 409 || attempt >= 2) throw err;
        const fresh = await this.get(source);
        if (!fresh || fresh.revision !== note.revision) throw conflict();
        note = fresh;
      }
    }
  }
}
function publicNote(note: SavedNote | null) {
  if (!note) return null;
  const { _id, ...result } = note;
  delete result._etag;
  return {
    ...result,
    attachments: Frontmatter.linkedItems(note),
    driveFileUrl: `https://drive.google.com/file/d/${encodeURIComponent(_id)}/view`,
  };
}
async function get(uid: string, source: unknown) {
  const note = publicNote(
    await (await clientFor(uid)).get(Notebook.key(source)),
  );
  return note ? (await notebookIntro.resolve([note]))[0] : null;
}
async function save(uid: string, body: NoteInput) {
  const saved = await locked(uid, async () => (await clientFor(uid)).save(body));
  // A statistics query must not prolong the write lock or turn a completed
  // save into another upload after a transient database failure.
  const count = await creationCount(uid).catch(() => {
    debug.error("Could not refresh the notebook creation count after saving.");
  });
  return { ...publicNote(saved), lifetime_created: count };
}
async function remove(
  uid: string,
  source: string,
  version: unknown,
  contentRevision: unknown,
  draftMedia?: unknown,
) {
  return locked(uid, async () =>
    (await clientFor(uid)).remove(source, version, contentRevision, draftMedia),
  );
}
async function list(uid: string, offset = 0, query = "", tag = "") {
  if (
    typeof query !== "string" ||
    query.length > 500 ||
    typeof tag !== "string" ||
    tag.length > 200
  )
    throw createError(400, "Invalid note search.");
  const search = Notebook.normalizeSearch(query.trim()),
    filter = Notebook.normalizeSearch(tag.trim().replace(/^#/, ""));
  if (filter && !/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*$/u.test(filter))
    throw createError(400, "Invalid hashtag.");
  const {notes: all, skipped} = await (await clientFor(uid)).overview();
  const notes = all.filter(
    (note) =>
      (!search ||
        Notebook.normalizeSearch(
          `${note.source_title}\n${note.title || ""}\n${note.markdown}`,
        ).includes(search)) &&
      (!filter ||
        note.hashtags.some((t) => Notebook.normalizeSearch(t) === filter)),
  );
  notes.sort(
    (a, b) =>
      b.updated_at.localeCompare(a.updated_at) ||
      a.source_key.localeCompare(b.source_key),
  );
  return {
    notes: await notebookIntro.resolve(
      notes.slice(offset, offset + 12).map((note) => publicNote(note)!),
    ),
    hasMore: notes.length > offset + 12,
    skipped,
  };
}
async function tagList(uid: string) {
  const counts = new Map<string, {tag: string; count: number}>();
  const {notes} = await (await clientFor(uid)).overview();
  for (const note of notes) {
    const seen = new Set<string>();
    for (const tag of note.hashtags) {
      const key = Notebook.normalizeSearch(tag);
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = counts.get(key);
      if (entry) entry.count++;
      else counts.set(key, {tag, count: 1});
    }
  }
  return [...counts.values()].sort((a,b) => a.tag.localeCompare(b.tag));
}
async function links(uid: string, query = "", title?: string) {
  if (
    typeof query !== "string" ||
    query.length > 500 ||
    (title !== undefined && (typeof title !== "string" || title.length > 500))
  )
    throw createError(400, "Invalid note title.");
  const notes = (await (await clientFor(uid)).overview()).notes.filter(
    (note) => note.title,
  );
  if (title !== undefined) {
    const matches = notes.filter(
      (note) => normalizeTitle(note.title) === normalizeTitle(title),
    );
    if (!matches.length)
      throw createError(
        404,
        "This linked note was renamed or deleted, or does not exist yet.",
      );
    if (matches.length > 1)
      throw createError(
        409,
        "Multiple Drive notes have this title. Give them unique titles before following this link.",
      );
    return { note: publicNote(matches[0]) };
  }
  return {notes: matchingNoteTitles(notes, query)};
}
async function backlinks(uid: string, source: unknown, title: string, origin: string) {
  const key = Notebook.key(source);
  if (title.length > 500) throw createError(400, "Invalid note title.");
  const {notes: all, skipped} = await (await clientFor(uid)).overview();
  const uniqueTitle = all.some(n => n.source_key !== key && normalizeTitle(n.title) === normalizeTitle(title)) ? "" : title;
  const matches = all.filter(n => {
    if (n.source_key === key || !n.html.includes("href=")) return false;
    const $ = parseHtml(n.html, null, false);
    return $("a[href]").toArray().some(a => linksToNote(a.attribs.href, a.attribs["data-notebook-wiki"] ?? null, key, uniqueTitle, origin));
  });
  return { notes: await notebookIntro.resolve(matches.map(n => publicNote(n)!)), skipped };
}
async function related(uid: string, source: unknown) {
  Notebook.key(source);
  return (await attachedNotes(await clientFor(uid), [Notebook.key(source)]))
    .filter((note) => note.source_key !== source)
    .map(publicNote);
}
async function status(uid: string, sources: unknown) {
  if (!Array.isArray(sources) || sources.length > 200)
    throw createError(400, "Invalid note sources.");
  const keys = [...new Set(sources.map(Notebook.key))];
  if (!keys.length) return [];
  const store = await clientFor(uid),
    result = new Set();
  await store.folder();
  const modes = new Set(
    (
      await sql(
        "SELECT source_key FROM user_notebook_link_modes WHERE user_uid=? AND source_key IN (?)",
        [uid, keys],
      )
    ).map((row) => row.source_key),
  );
  for (const source of keys) {
    if (modes.has(source)) continue; // Explicit links are checked through the index below.
    const id = await store.mapping(source);
    if (!id) continue;
    try {
      const file = (
        await store.request(`drive/v3/files/${id}`, {
          params: { fields: "trashed,parents" },
        })
      ).data;
      if (!file.trashed && file.parents?.includes(store.record.folder_id))
        result.add(source);
    } catch (err) {
      if (statusCode(err) !== 404) throw err;
    }
  }
  for (const note of await attachedNotes(store, keys))
    for (const target of note.attachments || [])
      if (keys.includes(target.source_key)) result.add(target.source_key);
  return [...result];
}
async function migrate(uid: string) {
  return locked(uid, async () => {
    const store = await clientFor(uid, true);
    if (store.record.migrated) return { done: true, remaining: 0 };
    await store.ensureFolder();
    await Notebook.ensureStarted(uid);
    // Copy small resumable batches; never remove the original database notes.
    const rows = await sql(
      "SELECT * FROM user_notebook WHERE user_uid=? ORDER BY source_key",
      [uid],
    );
    let processed = 0;
    for (const row of rows) {
      const id = await store.reserve(row.source_key);
      let note;
      try {
        note = await store.read(id, row.source_key);
      } catch (err) {
        if (statusCode(err) !== 404) throw err;
      }
      const original = {
        ...validate({ ...row, tags: Notebook.storedTags(row) }),
        created_at: row.created_at
          ? new Date(row.created_at).toISOString()
          : null,
        updated_at: row.updated_at
          ? new Date(row.updated_at).toISOString()
          : null,
      };
      if (!note) {
        await store.upload(id, original, null, true);
        note = await store.read(id, row.source_key);
        ++processed;
      }
      if (
        !note ||
        note.markdown !== original.markdown ||
        note.title !== original.title ||
        note.source_title !== original.source_title ||
        note.source_url !== original.source_url ||
        JSON.stringify(note.tags) !== JSON.stringify(original.tags)
      )
        throw createError(
          409,
          "An existing Drive note differs from the original. Migration stopped without overwriting either copy.",
        );
      await recordCreation(uid, id);
      if (processed >= 20) return { done: false, copied: processed };
    }
    await sql("UPDATE user_notebook_drive SET migrated=1 WHERE user_uid=?", [
      uid,
    ]);
    return { done: true, remaining: 0 };
  });
}
async function importFiles(uid: string, fileIds: unknown) {
  if (
    !Array.isArray(fileIds) ||
    !fileIds.length ||
    fileIds.length > 20 ||
    fileIds.some(
      (id) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,200}$/.test(id),
    )
  )
    throw createError(400, "Choose between 1 and 20 Markdown files.");
  return locked(uid, async () => {
    const store = await clientFor(uid);
    await store.folder();
    const ids = [...new Set(fileIds)];
    await store.discover(ids);
    const mappings = await sql(
      "SELECT source_key,file_id FROM user_notebook_drive_files WHERE user_uid=?",
      [uid],
    );
    const notes = [];
    for (const id of ids) {
      const entry = mappings.find((mapping) => mapping.file_id === id);
      if (entry) notes.push(publicNote(await store.read(id, entry.source_key)));
    }
    return { notes: notes.filter(Boolean) };
  });
}
async function exportZip(uid: string) {
  const zip = new admZip();
  for (const note of await (await clientFor(uid)).all())
    zip.addFile(
      filename(note),
      Buffer.from(Notebook.exportMarkdown(note), "utf8"),
    );
  return zip.toBufferPromise();
}
export default {
  uploadMedia: async (uid: string, name: string, type: string, bytes: Buffer) =>
    (await clientFor(uid)).uploadMedia(name, type, bytes),
  image: async (uid: string, id: string) => (await clientFor(uid)).image(id),
  discardMedia: (uid: string, id: string) => locked(uid, async () => {
    const store = await clientFor(uid);
    await store.queueMedia(new Set([id]));
    await store.reconcileMedia("", "");
  }),
  ensureTable,
  shadowClient: (uid: string) => clientFor(uid, true),
  connectionStatus,
  connect,
  disconnect,
  migrate,
  get,
  save,
  remove,
  list,
  status,
  stats,
  cards: async (uid: string, versions: Map<string, string>) => (await clientFor(uid)).cards(versions),
  tagList,
  backlinks,
  links,
  related,
  exportZip,
  expand: async (uid: string, body: NoteInput & { markdown: string }) =>
    save(uid, await Notebook.expandedDraft(body)),
  render: Notebook.render,
  exportMarkdown: Notebook.exportMarkdown,
  // Pure format and encryption helpers are exported for focused contract tests.
  encode,
  decode,
  encrypt,
  decrypt,
  validate,
  Store,
  SCOPE,
  importFiles,
};

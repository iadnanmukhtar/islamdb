import { flagBatchSize, flagReferences, isFlagReference } from "../../../../shared/quran-flags.js";
import { readerHistory, recentSearches, validPage } from "../../../../shared/reader-history.js";
import type { RowDataPacket } from "mysql2";
import { normalizeNotebookTheme } from "../../../../shared/notebook-theme.js";
import { normalizeIdArray, normalizeAliasArray, normalizeTafsirBookmarkArray } from "../bookmarkKeys.js";
type User = {uid: string; email?: string | null};
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : {};
}
import MySQL from "mysql";
import Utils from "../../reader/services/Utils.js";
import PaymentConfig from "./PaymentConfig.js";
import QuranFsrs from "../../quran/services/QuranFsrs.js";
import userNotebook from "../../notebook/services/UserNotebook.js";
import httpErrors from "http-errors";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const TABLE = 'user_settings';

function parseSettings(value: unknown) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch (err) {
    return {};
  }
}

function isOwnerEmail(email: string | null | undefined) {
  const ownerEmail = runtime.settings && runtime.settings.site && runtime.settings.site.email;
  return !!(email && ownerEmail && email.toLowerCase() === ownerEmail.toLowerCase());
}

function normalizeMushafBookmarkPage(page: unknown) {
  const parsed = parseInt(String(page), 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 604 ? parsed : null;
}

function normalizeReviewLimit(value: unknown) {
  const parsed = parseInt(String(value), 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 200 ? parsed : 10;
}

function normalizeReviewOrder(value: unknown) {
  const order = (value || '').toString().trim();
  return ['due_first', 'quran_order', 'random'].includes(order)
    ? order
    : 'due_first';
}

function normalizeReviewCategoryLimit(value: unknown, fallback: number, maximum: number) {
  const parsed = parseInt(String(value), 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= maximum ? parsed : fallback;
}

function normalizeReviewTimeBudget(value: unknown) {
  const parsed = parseInt(String(value), 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 240 ? parsed : 0;
}

function normalizeQuranScript(value: unknown) {
  const key = String(value || "").trim().toLowerCase();
  return ['uthmani', 'indo-pak', 'warsh'].includes(key) ? key : 'uthmani';
}

function normalizeSettings(settings: unknown) {
  const source = object(settings);
  delete source.quranFlags;
  delete source.readerHistory; // Private activity has its own endpoint and update lifecycle.
  const quran = object(source.quran);
  delete quran.dismissedHelpTours;
  const quranSettings = {
    ...quran,
    script: normalizeQuranScript(quran.script)
  };
  const notebook = object(source.notebook);
  const notebookSettings = {
    ...notebook,
    theme: normalizeNotebookTheme(notebook.theme)
  };
  const bookmarks = object(source.bookmarks);
  const bookmarksSettings = {
    hadiths: normalizeIdArray(bookmarks.hadiths),
    headings: normalizeIdArray(bookmarks.headings),
    tafsirs: normalizeTafsirBookmarkArray(bookmarks.tafsirs),
    mushafPage: normalizeMushafBookmarkPage(bookmarks.mushafPage)
  };
  const tafsirs = object(source.tafsirs);
  const order = object(tafsirs.order);
  const tafsirsSettings = {
    disabledAliases: normalizeAliasArray(tafsirs.disabledAliases),
    order: {
      en: normalizeAliasArray(order.en),
      ar: normalizeAliasArray(order.ar)
    }
  };
  const translations = object(source.translations);
  const translationDisabledAliases = normalizeAliasArray(translations.disabledAliases);
  const translationDisabled = new Set(translationDisabledAliases);
  const translationsSettings = {
    disabledAliases: translationDisabledAliases,
    order: normalizeAliasArray(translations.order).filter(alias => !translationDisabled.has(alias)),
    preferredAlias: normalizeAliasArray([translations.preferredAlias], 1)[0] || ''
  };
  const audio = object(source.audio);
  const audioSettings = {
    disabledReciters: normalizeAliasArray(audio.disabledReciters),
    preferredReciter: normalizeAliasArray([audio.preferredReciter], 1)[0] || 'juhani'
  };
  const memorization = object(source.memorization);
  const weakLimit = normalizeReviewCategoryLimit(
    memorization.weakLimit === undefined ? memorization.relearningLimit : memorization.weakLimit,
    3,
    50
  );
  const memorizationSettings = {
    schemaVersion: 1,
    reviewLimit: normalizeReviewLimit(memorization.reviewLimit),
    learningLimit: normalizeReviewCategoryLimit(memorization.learningLimit, 3, 50),
    weakLimit,
    memorizedLimit: normalizeReviewCategoryLimit(memorization.memorizedLimit, 10, 200),
    reviewTimeBudgetMinutes: normalizeReviewTimeBudget(memorization.reviewTimeBudgetMinutes),
    reviewOrder: normalizeReviewOrder(memorization.reviewOrder),
    fsrs: QuranFsrs.normalizeSettings(object(memorization.fsrs))
  };
  const profile = object(source.profile);
  const preferredLanguage = String(profile.preferredLanguage || profile.language || '').trim().toLowerCase();
  const profileSettings = {
    ...profile,
    preferredLanguage: PaymentConfig.supportedLanguage(preferredLanguage)
      ? preferredLanguage
      : PaymentConfig.defaultLanguage()
  };
  return { ...source, quran: quranSettings, notebook: notebookSettings, bookmarks: bookmarksSettings, tafsirs: tafsirsSettings, translations: translationsSettings, audio: audioSettings, memorization: memorizationSettings, profile: profileSettings };
}

async function getSettings(userUid: string) {
  const uid = Utils.escSQL(userUid);
  const rows = await runtime.query(`
    SELECT settings_json
    FROM ${TABLE}
    WHERE user_uid='${uid}'
    LIMIT 1
  `);
  if (!rows || !rows.length) return normalizeSettings({});
  return normalizeSettings(parseSettings(rows[0].settings_json));
}

async function isAdminUser(userId: string) {
  if (!userId) return false;
  const userSql = MySQL.escape(userId);
  const rows = await runtime.query(`
    SELECT admin, user_email
    FROM ${TABLE}
    WHERE user_uid=${userSql}
      OR user_email=${userSql}
    ORDER BY admin DESC, updatedAt DESC
    LIMIT 1
  `);
  return Boolean(rows && rows.length && (Number(rows[0].admin) === 1 || isOwnerEmail(rows[0].user_email)));
}

function normalizeUser(user: User | string) {
  if (typeof user === 'string') {
    return {
      uid: user,
      provider: 'google.com',
      email: user,
    };
  }
  return {
    uid: user && user.uid,
    provider: 'google.com',
    email: user && user.email ? user.email : null
  };
}

async function mergeLegacyEmailRow(user: User) {
  if (!user.email) return;
  const uidSql = MySQL.escape(user.uid);
  const emailSql = MySQL.escape(user.email);
  const legacyRows = await runtime.query(`
    SELECT user_uid, admin, settings_json
    FROM ${TABLE}
    WHERE user_uid<>${uidSql}
      AND (user_uid=${emailSql} OR user_email=${emailSql})
    ORDER BY admin DESC, updatedAt DESC
  `);
  if (!legacyRows || !legacyRows.length) return;
  const currentRows = await runtime.query(`
    SELECT user_uid, admin, settings_json
    FROM ${TABLE}
    WHERE user_uid=${uidSql}
    LIMIT 1
  `);
  if (!currentRows || !currentRows.length) {
    const sourceUidSql = MySQL.escape(legacyRows[0].user_uid);
    await runtime.query(`
      UPDATE ${TABLE}
      SET user_uid=${uidSql},
          user_email=${emailSql}
      WHERE user_uid=${sourceUidSql}
      LIMIT 1
    `);
    if (legacyRows.length > 1) {
      const duplicateUidsSql = legacyRows
        .slice(1)
        .map(row => MySQL.escape(row.user_uid))
        .join(',');
      await runtime.query(`DELETE FROM ${TABLE} WHERE user_uid IN (${duplicateUidsSql})`);
    }
    return;
  }
  const adminValue = legacyRows.some(row => Number(row.admin) === 1) ? 1 : 0;
  const legacySettings = legacyRows
    .map(row => normalizeSettings(parseSettings(row.settings_json)))
    .find(settings => JSON.stringify(settings) !== JSON.stringify(normalizeSettings({}))) || normalizeSettings({});
  const legacySettingsSql = MySQL.escape(JSON.stringify(legacySettings));
  await runtime.query(`
    UPDATE ${TABLE}
    SET admin=GREATEST(admin, ${adminValue}),
        user_email=${emailSql},
        settings_json=CASE
          WHEN JSON_LENGTH(settings_json)=0 THEN CAST(${legacySettingsSql} AS JSON)
          ELSE settings_json
        END
    WHERE user_uid=${uidSql}
    LIMIT 1
  `);
  const legacyUidsSql = legacyRows.map(row => MySQL.escape(row.user_uid)).join(',');
  await runtime.query(`DELETE FROM ${TABLE} WHERE user_uid IN (${legacyUidsSql})`);
}

async function ensureLoginUser(loginUser: User | string) {
  const user = normalizeUser(loginUser);
  if (!user.uid) throw new Error('Missing Google user id');
  await mergeLegacyEmailRow(user);
  const uidSql = MySQL.escape(user.uid);
  const emailSql = user.email ? MySQL.escape(user.email) : 'NULL';
  const settingsSql = MySQL.escape(JSON.stringify(normalizeSettings({})));
  await runtime.query(`
    INSERT INTO ${TABLE} (user_uid, user_email, settings_json)
    VALUES (${uidSql}, ${emailSql}, CAST(${settingsSql} AS JSON))
    ON DUPLICATE KEY UPDATE
      user_email=VALUES(user_email)
  `);
  if (isOwnerEmail(user.email)) {
    await runtime.query(`
      UPDATE ${TABLE}
      SET admin=1
      WHERE user_uid=${uidSql}
      LIMIT 1
    `);
  }
  return isAdminUser(user.uid);
}

// Presentation state is updated independently of full settings forms on either host.
async function saveNotebookFloating(user: User, input: unknown) {
  const Notebook = userNotebook;
  let state = null;
  if (input !== null) {
    const floating = object(input);
    const source = object(floating.source);
    if (!floating || typeof floating.minimized !== 'boolean') throw httpErrors(400, 'Invalid floating note.');
    state = { source: { source_key: Notebook.key(source.source_key),
      source_title: String(source.source_title || 'Note').slice(0, 500),
      source_url: Notebook.sourceUrl(source.source_url), markdown: '' }, minimized: floating.minimized };
  }
  const json = MySQL.escape(JSON.stringify(state));
  await runtime.query(`
    INSERT INTO ${TABLE} (user_uid, user_email, settings_json)
    VALUES (${MySQL.escape(user.uid)}, ${MySQL.escape(user.email || null)}, JSON_OBJECT('notebookFloating', CAST(${json} AS JSON)))
    ON DUPLICATE KEY UPDATE settings_json=JSON_SET(COALESCE(settings_json, JSON_OBJECT()), '$.notebookFloating', CAST(${json} AS JSON))
  `);
  return state;
}

async function getHistory(uid: string) {
  const rows = await runtime.query(`SELECT settings_json FROM ${TABLE} WHERE user_uid=${MySQL.escape(uid)}`);
  return readerHistory(parseSettings(rows[0]?.settings_json).readerHistory);
}

async function recordHistory(user: User, input: unknown) {
  const { page, search } = object(input);
  const href = recentSearches([search])[0];
  if (!(validPage(page) && search === undefined || href && page === undefined))
    throw httpErrors(400, "Invalid reader history entry.");

  return updateAccountField(user, "readerHistory", saved => {
    const history = readerHistory(object(saved));
    if (validPage(page)) history.page = page;
    else history.searches = recentSearches([href, ...history.searches]);
    return history;
  });
}

async function getQuranFlags(uid: string) {
  const rows = await runtime.query(`SELECT JSON_EXTRACT(settings_json, '$.quranFlags') AS flags
    FROM ${TABLE} WHERE user_uid=${MySQL.escape(uid)}`);
  return flagReferences(parseSettings(rows[0]?.flags));
}

async function updateQuranFlags(user: User, input: unknown) {
  const { add, remove } = object(input);
  if (!Array.isArray(add) || !Array.isArray(remove) || !add.every(isFlagReference) ||
      !remove.every(isFlagReference) || add.length + remove.length > flagBatchSize)
    throw httpErrors(400, "Invalid Quran flag changes.");
  return updateAccountField(user, "quranFlags", saved => {
    const flags = new Set(flagReferences(saved));
    for (const ref of add) flags.add(ref);
    for (const ref of remove) flags.delete(ref);
    return [...flags];
  });
}

// Lock only this account while merging concurrent changes from different devices.
async function updateAccountField<T>(user: User, field: "readerHistory" | "quranFlags", merge: (saved: unknown) => T) {
  const connection = await runtime.dbPool.promise().getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(`INSERT INTO ${TABLE} (user_uid, user_email, settings_json)
      VALUES (?, ?, JSON_OBJECT()) ON DUPLICATE KEY UPDATE user_uid=user_uid`, [user.uid, user.email || null]);
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT settings_json FROM ${TABLE} WHERE user_uid=? FOR UPDATE`, [user.uid]);
    const next = merge(parseSettings(rows[0].settings_json)[field]);
    await connection.execute(`UPDATE ${TABLE} SET settings_json=JSON_SET(
      COALESCE(settings_json, JSON_OBJECT()), '$.${field}', CAST(? AS JSON)) WHERE user_uid=?`,
      [JSON.stringify(next), user.uid]);
    await connection.commit();
    return next;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function saveSettings(loginUser: User | string, settings: unknown) {
  const user = normalizeUser(loginUser);
  if (!user.uid) throw new Error('Missing Google user id');
  await mergeLegacyEmailRow(user);
  const normalized = normalizeSettings(settings);
  const settingsSql = MySQL.escape(JSON.stringify(normalized));
  const uidSql = MySQL.escape(user.uid);
  const emailSql = user.email ? MySQL.escape(user.email) : 'NULL';
  await runtime.query(`
    INSERT INTO ${TABLE} (user_uid, user_email, settings_json)
    VALUES (${uidSql}, ${emailSql}, CAST(${settingsSql} AS JSON))
    ON DUPLICATE KEY UPDATE
      user_email=VALUES(user_email),
      settings_json=JSON_SET(VALUES(settings_json),
        '$.quranFlags', COALESCE(JSON_EXTRACT(settings_json, '$.quranFlags'), JSON_ARRAY()),
        '$.readerHistory', COALESCE(JSON_EXTRACT(settings_json, '$.readerHistory'), JSON_OBJECT()),
        '$.notebookFloating', COALESCE(JSON_EXTRACT(settings_json, '$.notebookFloating'), CAST('null' AS JSON)))
  `);
  return normalized;
}

export default {
  ensureLoginUser,
  getSettings,
  isAdminUser,
  normalizeSettings,
  getQuranFlags,
  updateQuranFlags,
  getHistory,
  recordHistory,
  saveNotebookFloating,
  saveSettings
};

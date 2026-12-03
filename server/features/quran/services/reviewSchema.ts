import type {RowDataPacket} from "mysql2";
import MySQL from "mysql";
import runtime from "../../../runtime.js";
import QuranFsrs from "./QuranFsrs.js";

function isSchemaRace(error: unknown, code: string, errno: number) {
  return typeof error === "object" && error !== null && (("code" in error && error.code === code) || ("errno" in error && Number(error.errno) === errno));
}
const sql = (value: string) => MySQL.escape(value);
let ensurePromise: Promise<void> | null = null;
export const TABLE = 'quran_ayah_memorization';
export const HISTORY_TABLE = 'quran_ayah_review_history';
export const SESSION_TABLE = 'quran_ayah_review_sessions';
export const SESSION_ITEM_TABLE = 'quran_ayah_review_session_items';
const USER_UID_DEFINITION = 'VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL';
async function ensureColumn(table: string, column: string, definition: string) {
  const columns = await runtime.query(`SHOW COLUMNS FROM ${table} LIKE ${sql(column)}`) || [];
  if (columns.length) return false;
  try {
    await runtime.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    return true;
  } catch (err) {
    // A second process can complete the same additive upgrade between SHOW and
    // ALTER. Treat only that race as success; every other schema error matters.
    if (!(isSchemaRace(err, 'ER_DUP_FIELDNAME', 1060))) throw err;
    return false;
  }
}

async function ensureEnumValue(table: string, column: string, definition: string, value: string) {
  const columns = await runtime.query(`SHOW COLUMNS FROM ${table} LIKE ${sql(column)}`) || [];
  if (!columns.length) return ensureColumn(table, column, definition);
  const type = (columns[0].Type || columns[0].type || '').toString().toLowerCase();
  if (type.includes(`'${value.toString().toLowerCase()}'`)) return false;
  await runtime.query(`ALTER TABLE ${table} MODIFY COLUMN ${column} ${definition}`);
  return true;
}

async function ensureColumnType(table: string, column: string, definition: string, expectedType: string) {
  const columns = await runtime.query(`SHOW COLUMNS FROM ${table} LIKE ${sql(column)}`) || [];
  if (!columns.length) return ensureColumn(table, column, definition);
  const type = (columns[0].Type || columns[0].type || '').toString().toLowerCase();
  if (type === expectedType.toLowerCase()) return false;
  await runtime.query(`ALTER TABLE ${table} MODIFY COLUMN ${column} ${definition}`);
  return true;
}

function normalizedIndexColumns(columns: string) {
  return columns.split(',').map(column => column.trim().replace(/\s+/g, ' ').toLowerCase());
}

function indexColumnsFromRows(rows: RowDataPacket[]) {
  return (rows || []).slice().sort((left, right) => Number(left.Seq_in_index) - Number(right.Seq_in_index))
    .map(row => `${row.Column_name}${row.Collation === 'D' ? ' DESC' : ''}`.toLowerCase());
}

function indexMatches(rows: RowDataPacket[], columns: string) {
  const actual = indexColumnsFromRows(rows);
  const expected = normalizedIndexColumns(columns);
  return actual.length === expected.length && actual.every((column, index) => column === expected[index]);
}

async function ensureIndex(table: string, name: string, columns: string) {
  const indexes = await runtime.query(`SHOW INDEX FROM ${table} WHERE Key_name=${sql(name)}`) || [];
  if (indexes.length && indexMatches(indexes, columns)) return false;
  try {
    await runtime.query(indexes.length
      ? `ALTER TABLE ${table} DROP INDEX ${name}, ADD KEY ${name} (${columns})`
      : `ALTER TABLE ${table} ADD KEY ${name} (${columns})`);
    return true;
  } catch (err) {
    if (!(isSchemaRace(err, 'ER_DUP_KEYNAME', 1061))) throw err;
    return false;
  }
}

export async function ensureTables() {
  if (!ensurePromise) {
    ensurePromise = (async function () {
      await runtime.query(`
        CREATE TABLE IF NOT EXISTS ${TABLE} (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_uid ${USER_UID_DEFINITION},
          surah_number SMALLINT UNSIGNED NOT NULL,
          ayah_number SMALLINT UNSIGNED NOT NULL,
          lifecycle_state ENUM('later','learning','weak','review','relearning','suspended','core') NOT NULL DEFAULT 'later',
          learning_progress ENUM('started','partial','nearly_memorized') DEFAULT NULL,
          learning_started_at DATETIME DEFAULT NULL,
          learning_last_worked_at DATETIME DEFAULT NULL,
          fully_memorized_at DATETIME DEFAULT NULL,
          stability DECIMAL(12,6) NOT NULL DEFAULT 0,
          difficulty DECIMAL(10,6) NOT NULL DEFAULT 5,
          last_reviewed_at DATETIME DEFAULT NULL,
          next_review_at DATETIME DEFAULT NULL,
          review_count INT UNSIGNED NOT NULL DEFAULT 0,
          lapse_count INT UNSIGNED NOT NULL DEFAULT 0,
          consecutive_successes INT UNSIGNED NOT NULL DEFAULT 0,
          last_grade ENUM('again','hard','good','easy') DEFAULT NULL,
          relearning_step TINYINT UNSIGNED NOT NULL DEFAULT 0,
          fsrs_state TINYINT UNSIGNED DEFAULT NULL,
          fsrs_scheduled_days INT UNSIGNED NOT NULL DEFAULT 0,
          fsrs_learning_steps SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          fsrs_version TINYINT UNSIGNED NOT NULL DEFAULT 6,
          suspended_at DATETIME DEFAULT NULL,
          suspended_from_state ENUM('later','learning','weak','review','relearning','core') DEFAULT NULL,
          row_version INT UNSIGNED NOT NULL DEFAULT 1,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_quran_ayah_memorization (user_uid, surah_number, ayah_number),
          KEY due_ayahs (user_uid, lifecycle_state, next_review_at),
          KEY fsrs_due_ayahs (user_uid, lifecycle_state, fsrs_state, next_review_at),
          KEY lifecycle_collection (user_uid, lifecycle_state, surah_number, ayah_number),
          KEY reviewed_recent (user_uid, last_reviewed_at, surah_number, ayah_number),
          KEY progress_user_order
            (user_uid, surah_number, ayah_number, lifecycle_state, fsrs_state, next_review_at, review_count)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await runtime.query(`
        CREATE TABLE IF NOT EXISTS ${HISTORY_TABLE} (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_uid ${USER_UID_DEFINITION},
          surah_number SMALLINT UNSIGNED NOT NULL,
          ayah_number SMALLINT UNSIGNED NOT NULL,
          reviewed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          grade ENUM('again','hard','good','easy') NOT NULL,
          lifecycle_state_before ENUM('later','learning','weak','review','relearning','suspended','core') NOT NULL,
          lifecycle_state_after ENUM('later','learning','weak','review','relearning','suspended','core') NOT NULL,
          scheduled_interval INT UNSIGNED NOT NULL DEFAULT 0,
          actual_elapsed_time DECIMAL(10,3) DEFAULT NULL,
          duration_seconds INT UNSIGNED DEFAULT NULL,
          mistake_count INT UNSIGNED DEFAULT NULL,
          prompt_count INT UNSIGNED DEFAULT NULL,
          session_id VARCHAR(64) DEFAULT NULL,
          attempt_token CHAR(36) DEFAULT NULL,
          memory_before JSON DEFAULT NULL,
          session_item_before JSON DEFAULT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY session_history (user_uid, session_id, reviewed_at),
          KEY undo_attempt (user_uid, attempt_token),
          KEY history_stats_cover (user_uid, reviewed_at, duration_seconds),
          KEY fsrs_optimizer_history (user_uid, surah_number, ayah_number, reviewed_at, grade)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await runtime.query(`
        CREATE TABLE IF NOT EXISTS ${SESSION_TABLE} (
          session_id CHAR(36) NOT NULL,
          user_uid ${USER_UID_DEFINITION},
          scheduled_limit SMALLINT UNSIGNED NOT NULL,
          learning_limit SMALLINT UNSIGNED NOT NULL DEFAULT 3,
          relearning_limit SMALLINT UNSIGNED NOT NULL,
          weak_limit SMALLINT UNSIGNED NOT NULL DEFAULT 3,
          memorized_limit SMALLINT UNSIGNED NOT NULL DEFAULT 10,
          time_budget_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          scheduled_reviewed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          learning_reviewed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          relearning_reviewed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          weak_reviewed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          memorized_reviewed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
          undo_attempt_token CHAR(36) DEFAULT NULL,
          session_mode ENUM('regular','surah','page','passage') NOT NULL DEFAULT 'regular',
          review_unit ENUM('ayah','passage') NOT NULL DEFAULT 'ayah',
          review_surah_number SMALLINT UNSIGNED DEFAULT NULL,
          review_page_limit SMALLINT UNSIGNED DEFAULT NULL,
          review_page_number SMALLINT UNSIGNED DEFAULT NULL,
          continue_forward TINYINT(1) NOT NULL DEFAULT 0,
          review_cursor_page SMALLINT UNSIGNED DEFAULT NULL,
          review_cursor_ref VARCHAR(16) DEFAULT NULL,
          started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          paused_at DATETIME DEFAULT NULL,
          ended_at DATETIME DEFAULT NULL,
          completed_at DATETIME DEFAULT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (session_id),
          KEY active_user_session (user_uid, completed_at, started_at DESC, session_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await runtime.query(`
        CREATE TABLE IF NOT EXISTS ${SESSION_ITEM_TABLE} (
          id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          session_id CHAR(36) NOT NULL,
          user_uid ${USER_UID_DEFINITION},
          surah_number SMALLINT UNSIGNED NOT NULL,
          ayah_number SMALLINT UNSIGNED NOT NULL,
          source_state ENUM('learning','relearning','weak','review','core','suspended') NOT NULL,
          queue_position INT UNSIGNED NOT NULL,
          unit_key VARCHAR(64) DEFAULT NULL,
          item_state ENUM('queued','retry_pending','reviewed','skipped') NOT NULL DEFAULT 'queued',
          attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
          current_token CHAR(36) DEFAULT NULL,
          presented_at DATETIME DEFAULT NULL,
          last_attempt_token CHAR(36) DEFAULT NULL,
          last_attempt_grade ENUM('again','hard','good','easy','skip') DEFAULT NULL,
          last_retry_queued TINYINT(1) NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_session_ayah (session_id, surah_number, ayah_number),
          KEY session_queue (session_id, item_state, queue_position)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await ensureColumn(TABLE, 'suspended_from_state', "ENUM('later','learning','weak','review','relearning','core') DEFAULT NULL");
      await ensureColumn(TABLE, 'fsrs_state', 'TINYINT UNSIGNED DEFAULT NULL');
      await ensureColumn(TABLE, 'fsrs_scheduled_days', 'INT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(TABLE, 'fsrs_learning_steps', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(TABLE, 'fsrs_version', 'TINYINT UNSIGNED NOT NULL DEFAULT 6');
      await ensureColumnType(TABLE, 'stability', 'DECIMAL(12,6) NOT NULL DEFAULT 0', 'decimal(12,6)');
      await ensureColumnType(TABLE, 'difficulty', 'DECIMAL(10,6) NOT NULL DEFAULT 5', 'decimal(10,6)');
      await ensureEnumValue(TABLE, 'lifecycle_state', "ENUM('later','learning','weak','review','relearning','suspended','core') NOT NULL DEFAULT 'later'", 'weak');
      await ensureEnumValue(TABLE, 'suspended_from_state', "ENUM('later','learning','weak','review','relearning','core') DEFAULT NULL", 'weak');
      await ensureEnumValue(HISTORY_TABLE, 'lifecycle_state_before', "ENUM('later','learning','weak','review','relearning','suspended','core') NOT NULL", 'weak');
      await ensureEnumValue(HISTORY_TABLE, 'lifecycle_state_after', "ENUM('later','learning','weak','review','relearning','suspended','core') NOT NULL", 'weak');
      await ensureEnumValue(SESSION_ITEM_TABLE, 'source_state', "ENUM('learning','relearning','weak','review','core','suspended') NOT NULL", 'core');
      await ensureEnumValue(SESSION_ITEM_TABLE, 'source_state', "ENUM('learning','relearning','weak','review','core','suspended') NOT NULL", 'suspended');
      await ensureColumn(SESSION_TABLE, 'learning_limit', 'SMALLINT UNSIGNED NOT NULL DEFAULT 3');
      await ensureColumn(SESSION_TABLE, 'weak_limit', 'SMALLINT UNSIGNED NOT NULL DEFAULT 3');
      await ensureColumn(SESSION_TABLE, 'memorized_limit', 'SMALLINT UNSIGNED NOT NULL DEFAULT 10');
      await ensureColumn(SESSION_TABLE, 'time_budget_minutes', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'scheduled_reviewed', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'learning_reviewed', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'relearning_reviewed', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'weak_reviewed', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'memorized_reviewed', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'undo_attempt_token', 'CHAR(36) DEFAULT NULL');
      await ensureEnumValue(SESSION_TABLE, 'session_mode', "ENUM('regular','surah','page') NOT NULL DEFAULT 'regular'", 'page');
      await ensureEnumValue(SESSION_TABLE, 'session_mode', "ENUM('regular','surah','page','passage') NOT NULL DEFAULT 'regular'", 'passage');
      await ensureColumn(SESSION_TABLE, 'review_unit', "ENUM('ayah','passage') NOT NULL DEFAULT 'ayah'");
      await ensureColumn(SESSION_TABLE, 'review_surah_number', 'SMALLINT UNSIGNED DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'review_page_limit', 'SMALLINT UNSIGNED DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'review_page_number', 'SMALLINT UNSIGNED DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'continue_forward', 'TINYINT(1) NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_TABLE, 'review_cursor_page', 'SMALLINT UNSIGNED DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'review_cursor_ref', 'VARCHAR(16) DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'paused_at', 'DATETIME DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'ended_at', 'DATETIME DEFAULT NULL');
      await ensureColumn(SESSION_TABLE, 'completed_at', 'DATETIME DEFAULT NULL');
      await ensureColumn(SESSION_ITEM_TABLE, 'attempts', 'TINYINT UNSIGNED NOT NULL DEFAULT 0');
      await ensureColumn(SESSION_ITEM_TABLE, 'unit_key', 'VARCHAR(64) DEFAULT NULL');
      await ensureColumn(SESSION_ITEM_TABLE, 'current_token', 'CHAR(36) DEFAULT NULL');
      await ensureColumn(SESSION_ITEM_TABLE, 'presented_at', 'DATETIME DEFAULT NULL');
      await ensureColumn(SESSION_ITEM_TABLE, 'last_attempt_token', 'CHAR(36) DEFAULT NULL');
      await ensureColumn(SESSION_ITEM_TABLE, 'last_attempt_grade', "ENUM('again','hard','good','easy','skip') DEFAULT NULL");
      await ensureColumn(SESSION_ITEM_TABLE, 'last_retry_queued', 'TINYINT(1) NOT NULL DEFAULT 0');
      await ensureColumn(HISTORY_TABLE, 'attempt_token', 'CHAR(36) DEFAULT NULL');
      await ensureColumn(HISTORY_TABLE, 'memory_before', 'JSON DEFAULT NULL');
      await ensureColumn(HISTORY_TABLE, 'session_item_before', 'JSON DEFAULT NULL');
      await ensureIndex(TABLE, 'reviewed_recent', 'user_uid, last_reviewed_at, surah_number, ayah_number');
      await ensureIndex(TABLE, 'due_ayahs', 'user_uid, lifecycle_state, next_review_at');
      await ensureIndex(TABLE, 'lifecycle_collection', 'user_uid, lifecycle_state, surah_number, ayah_number');
      await ensureIndex(TABLE, 'fsrs_due_ayahs', 'user_uid, lifecycle_state, fsrs_state, next_review_at');
      await ensureIndex(TABLE, 'progress_user_order', 'user_uid, surah_number, ayah_number, lifecycle_state, fsrs_state, next_review_at, review_count');
      await ensureIndex(HISTORY_TABLE, 'history_stats_cover', 'user_uid, reviewed_at, duration_seconds');
      await ensureIndex(HISTORY_TABLE, 'fsrs_optimizer_history', 'user_uid, surah_number, ayah_number, reviewed_at, grade');
      await ensureIndex(HISTORY_TABLE, 'session_history', 'user_uid, session_id, reviewed_at');
      await ensureIndex(HISTORY_TABLE, 'undo_attempt', 'user_uid, attempt_token');
      await ensureIndex(SESSION_TABLE, 'active_user_session', 'user_uid, completed_at, started_at DESC, session_id');
      await ensureIndex(SESSION_TABLE, 'paused_user_session', 'user_uid, completed_at, paused_at DESC, session_id');
      await runtime.query(`
        UPDATE ${TABLE}
        SET suspended_from_state=CASE
          WHEN relearning_step>0 OR last_grade='again' THEN 'relearning'
          WHEN fully_memorized_at IS NOT NULL OR review_count>0 THEN 'review'
          WHEN learning_started_at IS NOT NULL THEN 'learning'
          ELSE 'later'
        END
        WHERE lifecycle_state='suspended' AND suspended_from_state IS NULL
      `);
      await runtime.query(`
        UPDATE ${TABLE}
        SET lifecycle_state='weak', row_version=row_version+1
        WHERE lifecycle_state='review'
          AND difficulty>${Number(QuranFsrs.WEAK_DIFFICULTY_THRESHOLD)}
      `);
      await runtime.query(`
        UPDATE ${TABLE}
        SET lifecycle_state='core', next_review_at=NULL, fsrs_scheduled_days=0,
          relearning_step=0, fully_memorized_at=COALESCE(fully_memorized_at,NOW()),
          row_version=row_version+1
        WHERE lifecycle_state IN ('review','weak')
          AND stability>${Number(QuranFsrs.CORE_STABILITY_THRESHOLD_DAYS)}
          AND difficulty<${Number(QuranFsrs.CORE_DIFFICULTY_MAXIMUM)}
      `);
    }()).catch(function (err) {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}


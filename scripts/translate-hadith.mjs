// Translate a hadith book's missing English matns one record at a time.
// Ported from the HadithDB utility; writes to the IslamDB database and queues
// the app's content-index worker so search and reader caches refresh.
// npx tsx scripts/translate-hadith.mjs <bookId> [num0] [--provider deepseek|openai]
//   [--model NAME] [--limit N] [--no-index]
import { enqueueIndexJob } from "./translation-index.mjs";
import mysql from "mysql2/promise";
import { connection, settings } from "./config.ts";
import {
  readOptions,
  replacePBUH,
  translate as bulkTranslate,
  trimToEmpty,
} from "./bulk-translations.mjs";

const pool = mysql.createPool(connection ?? settings.mysql.connection);
async function query(sql, params) {
  const [rows] = await pool.query(sql, params);
  return rows;
}
function escape(value) {
  return pool.escape(value);
}
function isFatalError(error) {
  const status = Number(error?.response?.status || error?.status || 0);
  if ([401, 402, 403].includes(status)) return true;
  const message = String(error?.response?.data?.error?.message || error?.message || "");
  return /insufficient[ _]?(balance|quota)|invalid[ _]?api[ _]?key/i.test(message);
}

function limitOption(args) {
  const index = args.indexOf("--limit");
  const value = index >= 0 ? Number(args[index + 1]) : 0;
  return Number.isInteger(value) && value > 0 ? value : 0;
}

function withoutLocalFlags(args) {
  const result = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--limit") {
      i += 1;
    } else if (args[i] === "--no-index") {
      continue;
    } else {
      result.push(args[i]);
    }
  }
  return result;
}

const args = process.argv.slice(2);
const options = readOptions(withoutLocalFlags(args));
const bookId = options.positional[0] || "8";
const num0 = options.positional[1] || "0";
const limit = limitOption(args);
const noIndex = args.includes("--no-index");

const rows = await query(
  `SELECT * FROM v_hadiths
   WHERE book_id=${Number(bookId)}
     AND (body_en IS NULL OR TRIM(body_en)='')
     AND (body IS NOT NULL AND TRIM(body)<>'')
     AND num0 >= ${Number(num0)}
   ORDER BY ordinal${limit > 0 ? ` LIMIT ${limit}` : ""}`,
);

console.log(`[${bookId}] ${rows.length} hadiths missing English.`);
const savedIds = [];
let translated = 0;
let failed = 0;
let fatal = null;

for (const item of rows) {
  if (fatal) break;
  try {
    const chapter = [
      item.h1_title_en,
      item.h2_title_en,
      item.h3_title_en,
      item.h1_title,
      item.h2_title,
      item.h3_title,
    ]
      .map(value => trimToEmpty(value))
      .find(Boolean);
    const collection =
      item.book_name_en ||
      item.book_shortName_en ||
      item.book_name ||
      item.book_shortName ||
      item.book_alias ||
      "";
    const prompt = `Treat this as a hadith matn from classical Islamic hadith literature.
Content type: hadith matn.
Hadith collection: ${collection}.
Reference: ${item.ref || ""}.
Chapter context: ${chapter || ""}.
Translate the following matn into clear English using its collection and chapter context. In personal names, render ibn/bin as "b." and bint as "bt.". Return only the translation:
${item.body}`;
    const text = await bulkTranslate(prompt, {
      targetLanguage: "en",
      provider: options.provider,
      model: options.model,
    });
    const bodyEn = replacePBUH(`✧ ${trimToEmpty(text)}`);
    const result = await query(
      `UPDATE hadiths
       SET body_en=${escape(bodyEn)}, temp_trans=1, lastmod=NOW()
       WHERE id=${Number(item.hId)}
         AND (body_en IS NULL OR TRIM(body_en)='')`,
    );
    if (result.affectedRows > 0) {
      translated += 1;
      savedIds.push(Number(item.hId));
      console.log(`[${item.ref}] translated (${translated}/${rows.length})`);
    }
  } catch (error) {
    if (isFatalError(error)) {
      fatal = error;
      console.error(
        `[${item.ref}] FATAL ${error.response?.status || ""}: ${error.response?.data?.error?.message || error.message}`,
      );
      break;
    }
    failed += 1;
    console.error(`[${item.ref}] failed: ${error.message}`);
  }
}

if (translated > 0) {
  await query(`UPDATE books SET content_lastmod=NOW() WHERE id=${Number(bookId)}`);
  if (!noIndex) await enqueueIndexJob(query, bookId, savedIds);
}

console.log(`\nSummary: ${rows.length} missing, ${translated} translated, ${failed} failed.`);
await pool.end();
if (fatal) process.exit(3);
process.exit(failed ? 2 : 0);

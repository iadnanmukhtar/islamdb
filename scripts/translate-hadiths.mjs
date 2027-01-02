// Translate missing or unreviewed hadith English matns with the configured LLM.
// Ported from the HadithDB utility; writes to the IslamDB database and queues
// the app's content-index worker so search and reader caches refresh.
// npx tsx scripts/translate-hadiths.mjs [--books a,b] [--missing-english]
//   [--missing-any-english] [--footnotes] [--body-en-contains TEXT]
//   [--ids a,b] [--overwrite] [--limit N] [--batch-size N] [--max-chars N]
//   [--concurrency N] [--provider deepseek|openai] [--model NAME]
//   [--dry-run] [--no-index]
import fs from "node:fs";
import path from "node:path";
import { enqueueIndexJob } from "./translation-index.mjs";
import axios from "axios";
import mysql from "mysql2/promise";
import { connection, root, settings } from "./config.ts";
import {
  normalizeArabicHonorifics,
  selectedModel,
  trimToEmpty,
} from "./bulk-translations.mjs";

const AHMAD_ID = 8;
const DEFAULT_BATCH_SIZE = 12;
const DEFAULT_MAX_CHARS = 6000;
const DEFAULT_CONCURRENCY = 4;
const MAX_ATTEMPTS = 5;
const ARABIC = /[\u0621-\u064A]/u;
const EXCLUDED_ALIASES = new Set(["suyuti", "ibnhisham"]);
const PROGRESS_DIR = path.join(root, "var/imports/retranslate-hadiths");
let fatal = null;
function isFatalError(error) {
  const status = Number(error?.response?.status || error?.status || 0);
  if ([401, 402, 403].includes(status)) return true;
  const message = String(error?.response?.data?.error?.message || error?.message || "");
  return /insufficient[ _]?(balance|quota)|invalid[ _]?api[ _]?key/i.test(message);
}

const pool = mysql.createPool(connection ?? settings.mysql.connection);
async function query(sql, params) {
  const [rows] = await pool.query(sql, params);
  return rows;
}
function escape(value) {
  return pool.escape(value);
}

function readOptions(args) {
  const options = {
    dryRun: args.includes("--dry-run"),
    missingEnglish: args.includes("--missing-english"),
    missingAny: args.includes("--missing-any-english"),
    footnotes: args.includes("--footnotes"),
    noIndex: args.includes("--no-index"),
    overwrite: args.includes("--overwrite"),
    bodyEnContains: null,
    provider: null,
    model: null,
    limit: 0,
    books: [],
    ids: [],
    batchSize: DEFAULT_BATCH_SIZE,
    maxChars: DEFAULT_MAX_CHARS,
    concurrency: DEFAULT_CONCURRENCY,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--limit" && args[i + 1]) {
      options.limit = Number(args[i + 1]);
      i++;
    } else if (arg === "--books" && args[i + 1]) {
      options.books = String(args[i + 1])
        .split(",")
        .map(value => value.trim())
        .filter(Boolean);
      i++;
    } else if (arg === "--body-en-contains" && args[i + 1]) {
      options.bodyEnContains = args[i + 1];
      i++;
    } else if (arg === "--ids" && args[i + 1]) {
      options.ids = String(args[i + 1])
        .split(",")
        .map(value => Number(value.trim()))
        .filter(value => Number.isInteger(value) && value > 0);
      i++;
    } else if (arg === "--batch-size" && args[i + 1]) {
      options.batchSize = Number(args[i + 1]);
      i++;
    } else if (arg === "--max-chars" && args[i + 1]) {
      options.maxChars = Number(args[i + 1]);
      i++;
    } else if (arg === "--concurrency" && args[i + 1]) {
      options.concurrency = Number(args[i + 1]);
      i++;
    } else if (arg === "--provider" && args[i + 1]) {
      options.provider = args[i + 1].toLowerCase();
      i++;
    } else if (arg === "--model" && args[i + 1]) {
      options.model = args[i + 1];
      i++;
    } else if (/^\d+$/.test(arg)) {
      options.limit = Number(arg);
    }
  }
  options.batchSize = Math.max(1, Number(options.batchSize) || DEFAULT_BATCH_SIZE);
  options.maxChars = Math.max(500, Number(options.maxChars) || DEFAULT_MAX_CHARS);
  options.concurrency = Math.max(1, Number(options.concurrency) || DEFAULT_CONCURRENCY);
  return options;
}

async function loadTargetBooks(options) {
  if (options.books.length) {
    const wanted = options.books.slice();
    const rows = await query(
      `SELECT id, alias, type, hidden, shortName_en, name_en, author_en
       FROM books WHERE alias IN (${wanted.map(alias => escape(alias)).join(",")})`,
    );
    const byAlias = new Map(rows.map(book => [book.alias, book]));
    return wanted.map(alias => byAlias.get(alias)).filter(Boolean);
  }
  const rows = await query(`
    SELECT id, alias, type, hidden, shortName_en, name_en, author_en
    FROM books
    WHERE id=${AHMAD_ID} OR (id>${AHMAD_ID} AND type='hadith' AND hidden=0)
    ORDER BY CASE WHEN id=${AHMAD_ID} THEN 0 ELSE 1 END, id`);
  return rows.filter(book => book && !EXCLUDED_ALIASES.has(book.alias));
}

function bookContext(book) {
  return {
    book_alias: book.alias,
    book_title: trimToEmpty(
      book.shortName_en || book.name_en || book.title_en || book.shortName || book.title,
    ),
    author: trimToEmpty(book.author_en || book.author || ""),
  };
}

const USING_TRANSLATION = /\(Using translation from /i;
const PREAMBLE =
  /^(?:✧\s*)?(?:here is|here's|sure|certainly|of course|below is|translation|the translation|i'll translate)/i;

const FOOTNOTE_RULES = `
Some items include a "footnote" with Suyuti's source references, bracketed book codes, narrator attributions, grading, and scholarly commentary.
Translate "matn" into "body_en" only when "translate_body" is true, and translate "footnote" into "footnote_en" only when "translate_footnote" is true. Use the matn as context for the footnote translation.
For footnote_en, preserve every source attribution, narrator, grade, variant wording, and comment, and expand every Suyuti source code to its collection name using this legend:
خ = Sahih al-Bukhari; م = Sahih Muslim; حب = Sahih Ibn Hibban; ك = al-Hakim, al-Mustadrak; ض = Diya al-Maqdisi, al-Mukhtarah; د = Abu Dawud; ت = Tirmidhi; ن = Nasai; هـ = Ibn Majah; ط = Abu Dawud al-Tayalisi; حم = Musnad Ahmad; عم = Abdullah b. Ahmad's additions to Musnad Ahmad; عب = Abd al-Razzaq; ص = Said b. Mansur; ش = Ibn Abi Shaybah; ع = Abu Yaala; طب = Tabarani, al-Mu'jam al-Kabir; طس = Tabarani, al-Awsat; طص = Tabarani, al-Saghir; قط = Daraqutni; هب = Bayhaqi, Shuab al-Iman; هق = Bayhaqi, al-Sunan; ق = Bayhaqi, al-Sunan; عق = Uqayli, al-Duafa; عد = Ibn Adi, al-Kamil; خط = al-Khatib; كر = Ibn Asakir, Tarikh Dimashq; تخ = Bukhari, al-Tarikh; خد = Bukhari, al-Adab al-Mufrad; حل = Abu Nuaym, al-Hilyah; ز = Bazzar; بز = Bazzar; فر = Daylami, al-Firdaws; طك = Tabarani, al-Kabir.
Codes may be bracketed (e.g. [خ]) or appear as standalone tokens separated by spaces or commas (e.g. "خ في تاريخه هـ، ك، طب"). Replace each code with the collection name itself (do not keep the code and do not write both the code and the name); translate any Arabic phrase following a code as usual, e.g. "خ في تاريخه" becomes "Bukhari in his al-Tarikh".
Do not invent sources or grades. If a code is missing from the legend, translate its accompanying Arabic name. Do not output Arabic script in footnote_en except honorific symbols.
Return only a strict JSON object keyed by each hadith id whose value is an object containing only the requested fields: include "body_en" only when translate_body is true, and include "footnote_en" only when translate_footnote is true.`;

function promptForBatch(rows, book, options) {
  const context = bookContext(book);
  const hadiths = {};
  for (const row of rows) {
    const item = {
      reference: `${book.alias}:${row.num}`,
      chapter: [row.h1_title_en, row.h2_title_en, row.h3_title_en]
        .map(value => trimToEmpty(value))
        .filter(Boolean)
        .join(" > "),
      matn: row.body,
      translate_body: row._needBody,
    };
    if (row._needFootnote) {
      item.footnote = row.footnote;
      item.translate_footnote = true;
    }
    hadiths[String(row.id)] = item;
  }
  const footnoteInstructions = options.footnotes ? FOOTNOTE_RULES : "";
  const returnRule = options.footnotes
    ? `Return only a JSON object keyed by each hadith id. Each value must contain the requested field(s): body_en when translate_body is true and footnote_en when translate_footnote is true.`
    : `Return only a JSON object whose keys are the supplied hadith IDs and whose values are the complete English translations.`;
  return [
    {
      role: "system",
      content: `Treat the source as classical Islamic hadith literature.
The content type is a hadith matn (the narrated text itself) from ${context.book_title}${context.author ? ` by ${context.author}` : ""}.
Translate each Arabic matn into clear, faithful, natural English.
Preserve every statement, name, honorific, qualification, uncertainty, repetition, and paragraph break. Do not summarize, abridge, modernize, harmonize, fact-check, or add interpretation.
Use conventional scholarly transliteration for names and key terms. Use Makkah and Madinah. In personal names, render ibn/bin as "b." and bint as "bt.".
Keep ﷺ and ؓ exactly as they are. Render عليه السلام as (peace be upon him).
Use the supplied book and chapter context only to disambiguate technical terminology, names, pronouns, and the scope of the matn; do not translate, summarize, or output the context unless that information appears in the matn.
${footnoteInstructions}
${returnRule}`,
    },
    {
      role: "user",
      content: JSON.stringify({ book: { title: context.book_title, author: context.author }, hadiths }),
    },
  ];
}

function parseTranslations(content, rows, providerLabel, options) {
  const cleaned = trimToEmpty(content)
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (error) {
    throw new Error(`${providerLabel} returned invalid JSON: ${error.message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error(`${providerLabel} returned a non-object response`);
  const translations = new Map();
  for (const row of rows) {
    const id = String(row.id);
    const entry = parsed[id];
    let rawBody;
    let rawFootnote;
    if (typeof entry === "string") {
      if (row._needBody) rawBody = entry;
      else if (row._needFootnote) rawFootnote = entry;
    } else if (entry && typeof entry === "object") {
      rawBody = entry.body_en ?? entry.translation ?? entry.text ?? entry.en;
      rawFootnote = entry.footnote_en ?? entry.footnote;
    }
    const out = {};
    if (row._needBody) {
      let value = trimToEmpty(rawBody);
      if (!value) throw new Error(`${providerLabel} omitted body translation for hadith id ${id}`);
      if (ARABIC.test(value))
        throw new Error(`Body translation still contains Arabic script for hadith id ${id}`);
      if (/\[(?:AI|Machine)\]/i.test(value))
        throw new Error(`Body translation contains a raw AI marker for hadith id ${id}`);
      if (PREAMBLE.test(value))
        throw new Error(`Body translation contains a chat preamble for hadith id ${id}`);
      if (USING_TRANSLATION.test(value))
        throw new Error(`Body translation kept the external translation note for hadith id ${id}`);
      value = normalizeArabicHonorifics(`✧ ${value.replace(/^✧\s*/, "")}`);
      for (const mark of ["ﷺ", "ؓ"])
        if (row.body.includes(mark) && !value.includes(mark))
          throw new Error(`Missing honorific ${mark} for hadith id ${id}`);
      out.body_en = value;
    }
    if (row._needFootnote) {
      let value = trimToEmpty(rawFootnote);
      if (!value) throw new Error(`${providerLabel} omitted footnote translation for hadith id ${id}`);
      if (ARABIC.test(value))
        throw new Error(`Footnote translation still contains Arabic script for hadith id ${id}`);
      if (/\[(?:AI|Machine)\]/i.test(value))
        throw new Error(`Footnote translation contains a raw AI marker for hadith id ${id}`);
      if (PREAMBLE.test(value))
        throw new Error(`Footnote translation contains a chat preamble for hadith id ${id}`);
      out.footnote_en = normalizeArabicHonorifics(`✧ ${value.replace(/^✧\s*/, "")}`);
    }
    if (Object.keys(out).length) translations.set(row.id, out);
  }
  return translations;
}

async function requestTranslations(rows, book, options) {
  const selected = selectedModel({
    targetLanguage: "en",
    provider: options.provider,
    model: options.model,
  });
  const isDeepSeek = selected.provider === "deepseek";
  const url = isDeepSeek
    ? "https://api.deepseek.com/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const response = await axios.post(
    url,
    {
      model: selected.model,
      messages: promptForBatch(rows, book, options),
      response_format: { type: "json_object" },
      ...(isDeepSeek
        ? { thinking: { type: "disabled" }, reasoning_effort: "none" }
        : {}),
    },
    {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${selected.key}`,
      },
      timeout: 240000,
    },
  );
  return parseTranslations(
    response.data.choices[0].message.content,
    rows,
    isDeepSeek ? "DeepSeek" : "OpenAI",
    options,
  );
}

async function saveTranslations(book, translations, options) {
  for (const column of ["body_en", "footnote_en"]) {
    const entries = [];
    for (const [id, fields] of translations) {
      if (fields[column] !== undefined) entries.push([Number(id), fields[column]]);
    }
    if (!entries.length) continue;
    const clauses = entries.map(([id, text]) => `WHEN ${id} THEN ${escape(text)}`);
    const ids = entries.map(([id]) => id);
    const guard =
      options.overwrite || options.bodyEnContains !== null
        ? ""
        : ` AND (${column} IS NULL OR TRIM(${column})='')`;
    await query(`
      UPDATE hadiths
      SET ${column}=CASE id ${clauses.join(" ")} END,
        temp_trans=1,
        lastmod=NOW()
      WHERE id IN (${ids.join(",")})${guard}`);
  }
}

function progressFilePath(alias) {
  return path.join(PROGRESS_DIR, `${alias}.done`);
}

function loadDone(alias) {
  try {
    if (!fs.existsSync(progressFilePath(alias))) return new Set();
    const content = fs.readFileSync(progressFilePath(alias), "utf8");
    return new Set(
      content
        .split("\n")
        .map(value => value.trim())
        .filter(Boolean)
        .map(Number),
    );
  } catch {
    return new Set();
  }
}

function markDone(alias, ids) {
  fs.mkdirSync(PROGRESS_DIR, { recursive: true });
  fs.appendFileSync(progressFilePath(alias), `${ids.map(id => String(id)).join("\n")}\n`);
}

async function loadRows(book, options) {
  const missingBody =
    "(h.body IS NOT NULL AND TRIM(h.body)<>'' AND (h.body_en IS NULL OR TRIM(h.body_en)=''))";
  const missingFootnote =
    "(h.footnote IS NOT NULL AND TRIM(h.footnote)<>'' AND (h.footnote_en IS NULL OR TRIM(h.footnote_en)=''))";
  const predicate = options.ids.length
    ? `h.id IN (${options.ids.join(",")})`
    : options.bodyEnContains !== null
      ? `h.body IS NOT NULL AND TRIM(h.body)<>'' AND h.body_en LIKE ${escape(`%${options.bodyEnContains}%`)}`
      : options.missingAny
      ? `(${missingBody} OR ${missingFootnote})`
      : options.missingEnglish
        ? missingBody
        : "h.lastfixed IS NULL AND h.body IS NOT NULL AND TRIM(h.body)<>''";
  const sql = `
    SELECT h.id, h.num, h.body, h.body_en, h.footnote, h.footnote_en,
      b.alias AS book_alias, b.shortName_en AS book_shortName_en, b.name_en AS book_name_en, b.author_en AS book_author_en,
      t1.title_en AS h1_title_en, t1.title AS h1_title,
      t2.title_en AS h2_title_en, t2.title AS h2_title,
      t3.title_en AS h3_title_en, t3.title AS h3_title
    FROM hadiths h
    JOIN books b ON b.id=h.bookId
    LEFT JOIN toc t1 ON t1.bookId=h.bookId AND t1.level=1 AND t1.h1=h.h1
    LEFT JOIN toc t2 ON t2.bookId=h.bookId AND t2.level=2 AND t2.h1=h.h1 AND t2.h2=h.h2
    LEFT JOIN toc t3 ON t3.bookId=h.bookId AND t3.level=3 AND t3.h1=h.h1 AND t3.h2=h.h2 AND t3.h3=h.h3
    WHERE h.bookId=${Number(book.id)}
      AND ${predicate}
    ORDER BY h.ordinal, h.id
    ${options.limit > 0 ? `LIMIT ${options.limit}` : ""}`;
  return query(sql);
}

async function translateBatch(book, rows, options, progress, failures) {
  if (fatal) return;
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (fatal) return;
    try {
      const translations = await requestTranslations(rows, book, options);
      await saveTranslations(book, translations, options);
      markDone(book.alias, rows.map(row => Number(row.id)));
      for (const id of translations.keys()) progress.ids.add(Number(id));
      progress.done += translations.size;
      console.log(
        `[${book.alias}] translated ${progress.done}/${progress.total} (ids ${rows[0].id}-${rows[rows.length - 1].id})`,
      );
      return;
    } catch (error) {
      lastError = error;
      if (isFatalError(error)) {
        fatal = error;
        console.error(
          `[${book.alias}] FATAL ${error.response?.status || ""} on ids ${rows[0].id}-${rows[rows.length - 1].id}: ${error.response?.data?.error?.message || error.message}`,
        );
        return;
      }
      console.error(
        `[${book.alias}] attempt ${attempt}/${MAX_ATTEMPTS} failed ids ${rows[0].id}-${rows[rows.length - 1].id}: ${error.response?.data?.error?.message || error.message}`,
      );
      if (attempt < MAX_ATTEMPTS)
        await new Promise(resolve =>
          setTimeout(resolve, Math.min(30000, 1000 * 2 ** (attempt - 1))),
        );
    }
  }
  if (fatal) return;
  console.error(
    `[${book.alias}] batch failed after ${MAX_ATTEMPTS} attempts; retrying ids ${rows[0].id}-${rows[rows.length - 1].id} individually.`,
  );
  for (const row of rows) {
    if (fatal) return;
    let saved = false;
    for (let attempt = 1; attempt <= 2 && !saved; attempt++) {
      if (fatal) return;
      try {
        const translations = await requestTranslations([row], book, options);
        await saveTranslations(book, translations, options);
        markDone(book.alias, [Number(row.id)]);
        for (const id of translations.keys()) progress.ids.add(Number(id));
        progress.done += 1;
        console.log(`[${book.alias}] translated ${progress.done}/${progress.total} (id ${row.id})`);
        saved = true;
      } catch (error) {
        lastError = error;
        if (isFatalError(error)) {
          fatal = error;
          console.error(
            `[${book.alias}] FATAL ${error.response?.status || ""} on id ${row.id}: ${error.response?.data?.error?.message || error.message}`,
          );
          return;
        }
        console.error(
          `[${book.alias}] individual attempt ${attempt}/2 failed id ${row.id}: ${error.response?.data?.error?.message || error.message}`,
        );
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }
    if (!saved) {
      failures.push(row.id);
      console.error(`[${book.alias}] SKIPPED id ${row.id}: ${lastError.message}`);
    }
  }
}

async function processBook(book, options) {
  const done =
    options.missingEnglish || options.missingAny || options.ids.length || options.bodyEnContains !== null
      ? new Set()
      : loadDone(book.alias);
  const rows = await loadRows(book, options);
  const pending = rows.filter(row => !done.has(Number(row.id)));
  for (const row of pending) {
    if (options.overwrite || options.bodyEnContains !== null) {
      row._needBody = !!trimToEmpty(row.body);
      row._needFootnote = !!options.footnotes && !!trimToEmpty(row.footnote);
    } else if (options.missingEnglish || options.missingAny) {
      row._needBody =
        !!trimToEmpty(row.body) && !trimToEmpty(row.body_en);
      row._needFootnote =
        !!options.footnotes && !!trimToEmpty(row.footnote) && !trimToEmpty(row.footnote_en);
    } else {
      row._needBody = !!trimToEmpty(row.body);
      row._needFootnote = !!options.footnotes && !!trimToEmpty(row.footnote);
    }
  }
  const work = pending.filter(row => row._needBody || row._needFootnote);
  const needBody = work.filter(row => row._needBody).length;
  const needFootnote = work.filter(row => row._needFootnote).length;
  console.log(
    `[${book.alias}] ${work.length} hadiths to translate (${needBody} bodies, ${needFootnote} footnotes)${options.dryRun ? " (dry run)" : ""}${options.limit > 0 ? ` (limited to ${options.limit})` : ""}.`,
  );
  if (!work.length || options.dryRun)
    return { alias: book.alias, id: book.id, total: work.length, translated: 0, failed: [], ids: [] };
  const batches = [];
  let current = [],
    currentChars = 0;
  for (const row of work) {
    const chars = row.body.length + (row._needFootnote ? row.footnote.length : 0);
    if (
      current.length &&
      (current.length >= options.batchSize || currentChars + chars > options.maxChars)
    ) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(row);
    currentChars += chars;
  }
  if (current.length) batches.push(current);
  const batchChars = batch =>
    batch.reduce((n, row) => n + row.body.length + (row._needFootnote ? row.footnote.length : 0), 0);
  console.log(
    `[${book.alias}] ${batches.length} batch(es), largest ${Math.max(...batches.map(batchChars))} chars`,
  );
  const progress = { done: 0, total: work.length, ids: new Set() };
  const failures = [];
  let next = 0;
  async function worker() {
    while (next < batches.length && !fatal) {
      const batch = batches[next++];
      await translateBatch(book, batch, options, progress, failures);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(options.concurrency, batches.length) }, worker),
  );
  return {
    alias: book.alias,
    id: book.id,
    total: work.length,
    translated: progress.done,
    failed: failures,
    ids: [...progress.ids],
  };
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  const books = await loadTargetBooks(options);
  console.log(
    `Target books (${books.length}): ${books.map(book => `${book.alias}#${book.id}`).join(", ")}`,
  );
  let grand = { total: 0, translated: 0, failed: [] };
  for (const book of books) {
    const result = await processBook(book, options);
    grand.total += result.total;
    grand.translated += result.translated;
    for (const id of result.failed) grand.failed.push(`${book.alias}:${id}`);
    if (!options.dryRun && result.translated > 0) {
      await query(`UPDATE books SET content_lastmod=NOW() WHERE id=${Number(book.id)}`);
      if (!options.noIndex) await enqueueIndexJob(query, book.id, result.ids);
    }
    if (fatal) break;
  }
  console.log(
    `\nSummary: ${grand.total} hadiths scanned, ${grand.translated} translated, ${grand.failed.length} failed.`,
  );
  if (grand.failed.length) console.error(`Failed ids:\n${grand.failed.join("\n")}`);
  return { options, grand, fatal };
}

try {
  const result = await main();
  await pool.end();
  if (result.fatal) {
    console.error(
      `Stopped early: ${result.fatal.response?.data?.error?.message || result.fatal.message}`,
    );
    process.exit(3);
  }
  process.exit(result.grand.failed.length ? 2 : 0);
} catch (error) {
  console.error(error.response?.data || error.stack || error);
  await pool.end().catch(() => {});
  process.exit(1);
}

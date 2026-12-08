import { wallFilterFields, wallSortFields } from "../server/features/community/articleCardFields.js";
import { indexFields, toIndexDocument } from "../server/features/search/indexDocument.js";
import { attachIndexGrades } from "../server/features/hadith/gradeIndex.js";
import { createHash } from "node:crypto";
import { isDeepStrictEqual, parseArgs } from "node:util";
import type { RowDataPacket } from "mysql2/promise";
import { pool, settings } from "../server/db.js";
import { acquirePublicationLock } from "../server/features/community/communityIndex.js";
import {
  indexName,
  searchClient,
  type Document,
} from "../server/features/search/searchService.js";
import { sources } from "../server/features/search/sources.js";

// Select candidates before applying the full indexer's visibility/content rules.
// This also picks up virtual reports and explanations affected by a parent edit.
const changed: Record<string, { from: string; dates: string[] }> = {
  record: {
    from: sources.record.from,
    dates: ["h.lastfixed", "h.lastmod", "b.lastmod", "b.created"],
  },
  virtual: {
    from: "hadiths_virtual v LEFT JOIN hadiths h ON h.id=v.hadithId JOIN books b ON b.id=v.bookId",
    dates: [
      "v.lastfixed",
      "v.lastmod",
      "h.lastfixed",
      "h.lastmod",
      "b.lastmod",
      "b.created",
    ],
  },
  commentary: {
    from: sources.commentary.from,
    dates: ["c.created", "c.lastmod", "b.lastmod", "b.created"],
  },
  intro: {
    from: sources.intro.from,
    dates: ["t.lastfixed", "t.lastmod", "b.lastmod", "b.created"],
  },
  article: {
    from: "community_posts p LEFT JOIN community_blog_imports l ON l.post_id=p.id LEFT JOIN community_blog_posts featured ON featured.post_id=p.id",
    dates: [
      "p.created_at",
      "p.updated_at",
      "p.published_at",
      "p.public_updated_at",
      "l.imported_at",
      "featured.created_at",
    ],
  },
};
for (const [name, owner, foreignKey] of [
  ["sharh", "hadiths", "hadith"],
  ["headingSharh", "toc", "toc"],
]) {
  changed[name] = {
    from: `hdith_${foreignKey}_sharh s LEFT JOIN ${owner} h ON h.id=s.${foreignKey}_id
      LEFT JOIN books hb ON hb.id=h.bookId
      LEFT JOIN hdith_sharh_sources ss ON ss.id=s.source_id
      LEFT JOIN sharh_book_mappings m ON m.source_id=ss.id
        AND m.source_title=IF(ss.source_book_id=-1,COALESCE(s.title,''),'')
      LEFT JOIN books b ON b.id=COALESCE(s.book_id,m.book_id)`,
    dates: [
      "s.content_updated_at",
      "h.lastfixed",
      "h.lastmod",
      "hb.lastmod",
      "b.lastmod",
    ],
  };
}

const usage = [
  "npm run reindex:search -- --canonical-toc [--dry-run]",
  "npm run reindex:search -- [--days N [--until ISO_TIMESTAMP] | --book ALIAS] [--source SOURCE] [--dry-run]",
  "npm run reindex:search -- --source SOURCE --id ID [--dry-run]",
  "Sources: " + Object.keys(sources).join(", "),
].join("\n");

async function main() {
  const { values } = parseArgs({
    options: {
      "canonical-toc": { type: "boolean" },
      days: { type: "string" },
      until: { type: "string" },
      book: { type: "string" },
      source: { type: "string" },
      id: { type: "string" },
      "dry-run": { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return console.log(usage);
  const days = values.days ?? "7";
  if (
    (values["canonical-toc"] && [values.source, values.book, values.id, values.days, values.until].some(v => v !== undefined)) ||
    (values.until !== undefined &&
      (values.book !== undefined ||
        values.id !== undefined ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(
          values.until,
        ) ||
        !Number.isFinite(Date.parse(values.until)))) ||
    !/^[1-9]\d{0,3}$/.test(days) ||
    (values.source !== undefined && !Object.hasOwn(sources, values.source)) ||
    (values.book !== undefined &&
      (!values.book.trim() ||
        values.days !== undefined ||
        values.id !== undefined)) ||
    (values.id !== undefined &&
      (!/^\d+$/.test(values.id) || !values.source || values.days))
  )
    throw Error(usage);

  const client = searchClient("write");
  // An incremental update requires a previously built index.
  const index = await client.getIndex<Document>(indexName);
  const conn = await pool.getConnection();
  try {
    const key = createHash("sha256")
      .update("islamdb/search/" + indexName)
      .digest("hex");
    const [locked] = await conn.execute<RowDataPacket[]>(
      "SELECT GET_LOCK(?,0) ok",
      [key],
    );
    if (Number(locked[0].ok) !== 1)
      throw Error("Another content index operation is running");
    if (values.book === "community" && values.source === "article" && !values["dry-run"]) {
      const current = await index.getSettings();
      const filters = current.filterableAttributes ?? [], sort = current.sortableAttributes ?? [];
      const missingFilters = wallFilterFields.filter(field => !filters.includes(field));
      const missingSort = wallSortFields.filter(field => !sort.includes(field));
      if (missingFilters.length || missingSort.length) {
        const task = await index.updateSettings({
          filterableAttributes: [...filters, ...missingFilters], sortableAttributes: [...sort, ...missingSort],
        });
        const result = await client.tasks.waitForTask(task, { timeout: 3600000 });
        if (result.status !== "succeeded") throw Error(result.error?.message ?? result.status);
      }
    }
    await conn.execute("SET @until=COALESCE(FROM_UNIXTIME(?),NOW(3))", [
      values.until ? Date.parse(values.until) / 1000 : null,
    ]);
    await conn.execute("SET @since=DATE_SUB(@until, INTERVAL ? DAY)", [
      Number(days),
    ]);
    const [bounds] = await conn.query<RowDataPacket[]>(
      "SELECT CAST(@since AS CHAR) start, CAST(@until AS CHAR) end",
    );
    console.log(
      indexName,
      values.id ? `${values.source}_${values.id}` : (values.book ?? bounds[0]),
      values["dry-run"] ? "(dry run)" : "",
    );
    await conn.query(
      "CREATE TEMPORARY TABLE recent_search_ids (id BIGINT UNSIGNED PRIMARY KEY)",
    );
    let pending: number[] = [];
    async function drain() {
      const tasks = await Promise.all(
        pending.map((id) =>
          client.tasks.waitForTask(id, { timeout: 3600000, interval: 1000 }),
        ),
      );
      for (const task of tasks) {
        if (task.status !== "succeeded")
          throw Error(
            `Task ${task.uid}: ${task.error?.message ?? task.status}`,
          );
      }
      pending = [];
    }
    async function enqueue(task: { taskUid: number }) {
      pending.push(task.taskUid);
      // Small TOC documents can share a larger Meilisearch indexing batch.
      if (pending.length >= (values["canonical-toc"] ? 96 : 16)) await drain();
    }
    for (const name of values["canonical-toc"] ? ["intro"] : values.source ? [values.source] : Object.keys(sources)) {
      const s = sources[name],
        revision = changed[name];
      if (name === "article") await acquirePublicationLock(conn, indexName);
      await conn.query("TRUNCATE TABLE recent_search_ids");
      if (values["canonical-toc"]) {
        await conn.query("INSERT INTO recent_search_ids SELECT toc_id FROM hadith_toc_canonical");
      } else if (values.id) {
        await conn.execute("INSERT INTO recent_search_ids VALUES (?)", [
          values.id,
        ]);
      } else if (values.book) {
        const alias = name === "article" ? "'community'" : "b.alias";
        await conn.execute(
          `INSERT INTO recent_search_ids SELECT DISTINCT ${s.id} FROM ${revision.from} WHERE ${alias}=?`,
          [values.book],
        );
      } else {
        const recent = revision.dates
          .map((d) => `${d} BETWEEN @since AND @until`)
          .join(" OR ");
        await conn.query(
          `INSERT INTO recent_search_ids SELECT DISTINCT ${s.id} FROM ${revision.from} WHERE ${recent}`,
        );
        if (name === "record") {
          await conn.query(`INSERT IGNORE INTO recent_search_ids
            SELECT h.id FROM quran_corpus_words w JOIN hadiths h ON h.h1=w.surah AND h.numInChapter=w.ayah
            JOIN books b ON b.id=h.bookId AND b.type='quran' WHERE w.created BETWEEN @since AND @until`);
        }
        if (name === "intro") {
          // The book-introduction URL depends on whether earlier headings contain reports.
          await conn.query(`INSERT IGNORE INTO recent_search_ids
            SELECT t.id FROM toc t JOIN (
              ${["toc", "hadiths", "hadiths_virtual"]
                .map(
                  (table) =>
                    `SELECT bookId FROM ${table} WHERE lastfixed BETWEEN @since AND @until
                  OR lastmod BETWEEN @since AND @until`,
                )
                .join(" UNION ")}
            ) affected ON affected.bookId=t.bookId
            WHERE t.level=2 AND t.h1=0 AND (COALESCE(t.intro,'')<>'' OR COALESCE(t.intro_en,'')<>'')`);
        }
      }
      const [[count]] = await conn.query<RowDataPacket[]>(
        "SELECT COUNT(*) total FROM recent_search_ids",
      );
      console.log(`${name}: ${count.total} candidate IDs`);
      let cursor = "-1",
        indexed = 0,
        removed = 0,
        unchanged = 0;
      let checked = 0,
        lastProgress = Date.now();
      const size = values["canonical-toc"] ? 500 : Math.max(1, Math.min(500, settings.search.batchSize));
      for (;;) {
        const [ids] = await conn.execute<RowDataPacket[]>(
          `SELECT id FROM recent_search_ids WHERE id>CAST(? AS DECIMAL(20)) ORDER BY id LIMIT ${size}`,
          [cursor],
        );
        if (!ids.length) break;
        const batch = ids.map((r) => String(r.id));
        const [data] = await conn.execute<RowDataPacket[]>(
          `SELECT ${s.id} sourceId,${indexFields(name, s.fields)} FROM ${s.from} WHERE ${s.id} IN (${batch.map(() => "?").join(",")}) AND (${s.where})`,
          batch,
        );
        // A book's aggregate modification date advances on individual edits.
        // Compare the projected documents so an edit need not rewrite the entire book.
        const stored = (
          await index.getDocuments({
            filter: [],
            ids: batch.map((id) => name + "_" + id),
            limit: batch.length,
          })
        ).results;
        const requested = new Set(batch.map((id) => name + "_" + id));
        if (stored.some((doc) => !requested.has(doc.id)))
          throw Error("Unexpected document in batch lookup");
        const existing = new Map(stored.map((doc) => [doc.id, doc]));
        await attachIndexGrades(data, async (sql, params = []) => (await conn.execute<RowDataPacket[]>(sql, params))[0]);
        const changedDocs = [];
        for (const row of data) {
          const doc = toIndexDocument(name, row);
          const previous = existing.get(doc.id);
          existing.delete(doc.id);
          if (isDeepStrictEqual(doc, previous)) unchanged++;
          else changedDocs.push(doc);
        }
        const deletes = [...existing.keys()];
        if (!values["dry-run"]) {
          let docs: Document[] = [],
            bytes = 0;
          for (const doc of changedDocs) {
            const length = Buffer.byteLength(JSON.stringify(doc));
            if (docs.length && bytes + length > 4 * 1024 * 1024) {
              await enqueue(await index.addDocuments(docs));
              docs = [];
              bytes = 0;
            }
            docs.push(doc);
            bytes += length;
          }
          if (docs.length) await enqueue(await index.addDocuments(docs));
          if (deletes.length)
            await enqueue(await index.deleteDocuments(deletes));
        }
        indexed += changedDocs.length;
        removed += deletes.length;
        cursor = batch.at(-1)!;
        checked += batch.length;
        if (Date.now() - lastProgress >= 30000) {
          console.log(`${name}: checked ${checked}/${count.total} candidates`);
          lastProgress = Date.now();
        }
      }
      await drain();
      console.log(
        `${name}: ${indexed} upserts, ${removed} deletion requests, ${unchanged} current`,
      );
    }
  } finally {
    conn.destroy();
  }
}
try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}

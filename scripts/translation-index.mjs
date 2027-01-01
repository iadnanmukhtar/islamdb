import { randomUUID } from "node:crypto";

const INDEX_CHUNK = 1000;

export async function enqueueIndexJob(query, bookId, ids) {
  const unique = [...new Set(ids.map(Number))].filter(id => Number.isInteger(id) && id > 0);
  if (!unique.length) return [];
  await query(`
    CREATE TABLE IF NOT EXISTS islamdb_content_index_jobs (
      id CHAR(36) PRIMARY KEY,
      scope LONGTEXT NOT NULL,
      created TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
  const jobs = [];
  for (let offset = 0; offset < unique.length; offset += INDEX_CHUNK) {
    const chunk = unique.slice(offset, offset + INDEX_CHUNK);
    const virtual = (
      await query(
        `SELECT id FROM hadiths_virtual WHERE hadithId IN (${chunk.map(() => "?").join(",")})`,
        chunk,
      )
    ).map(row => String(row.id));
    const job = randomUUID();
    await query(`INSERT INTO islamdb_content_index_jobs(id,scope) VALUES(?,?)`, [
      job,
      JSON.stringify({
        bodyBatch: true,
        record: chunk.map(String),
        virtual,
        intro: [],
        commentary: [],
        sharh: [],
        headingSharh: [],
        books: [],
      }),
    ]);
    jobs.push(job);
  }
  console.log(
    `[${bookId}] queued ${jobs.length} content index job(s) for ${unique.length} records`,
  );
  return jobs;
}

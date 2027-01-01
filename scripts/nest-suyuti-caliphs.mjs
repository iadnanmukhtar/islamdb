// Run after native-heading-depth.sql and reader rollout. No report IDs or references change.
import mysql from "mysql2/promise";
import assert from "node:assert/strict";
import { connection } from "./config.ts";

const db = await mysql.createConnection(connection);
const query = async (sql, args = []) => (await db.query(sql, args))[0];
try {
  await db.query("SELECT h4 FROM v_toc LIMIT 0");
  await db.beginTransaction();
  const [book] = await query("SELECT id FROM books WHERE alias='suyuti' FOR UPDATE");
  assert.equal(book.id, 1000);
  const headings = await query(`SELECT id,level,h2,h3,h4 FROM toc WHERE bookId=? AND h1=2
    AND h2 BETWEEN 0 AND 4 ORDER BY ordinal FOR UPDATE`, [book.id]);
  const ids = [115300,114387,114757,114802,114388,114389,114390];
  assert.deepEqual(headings.map(h => h.id), ids);
  const coordinates = headings.map(h => [h.level,+h.h2,+h.h3,+h.h4]);
  const target = [[2,1,0,0],[3,1,1,0],[4,1,1,1],[4,1,1,2],[3,1,2,0],[3,1,3,0],[3,1,4,0]];
  if (JSON.stringify(coordinates) !== JSON.stringify(target)) {
    assert.deepEqual(coordinates, [[2,0,0,0],[2,1,0,0],[3,1,2,0],[3,1,3,0],[2,2,0,0],[2,3,0,0],[2,4,0,0]]);
    const reports = await query(`SELECT id,num,num0,tocId FROM hadiths WHERE bookId=? AND h1=2
      AND h2 BETWEEN 0 AND 4 ORDER BY num0 FOR UPDATE`, [book.id]);
    assert.equal(reports.length, 7780);
    assert.ok(reports.every(r => ids.includes(r.tocId) && r.tocId !== ids[0]));
    for (const [i, [level,h2,h3,h4]] of target.entries()) {
      await query("UPDATE toc SET level=?,h2=?,h3=?,h4=?,lastfixed=NOW() WHERE id=?",
        [level,h2,h3 || null,h4 || null,ids[i]]);
    }
    const first = reports[0], last = reports.at(-1);
    await query("UPDATE toc SET count=?,start=?,start0=?,end=?,end0=? WHERE id=?",
      [reports.length,first.num,first.num0,last.num,last.num0,ids[0]]);
    await query(`UPDATE hadiths h JOIN toc t ON t.id=h.tocId SET h.h2=t.h2,h.h3=t.h3,h.lastfixed=NOW()
      WHERE h.bookId=? AND h.tocId IN (?)`, [book.id,ids]);
    assert.deepEqual(await query(`SELECT h.id,h.num,h.num0,h.tocId FROM hadiths h JOIN toc t ON t.id=h.tocId
      WHERE h.bookId=? AND h.h1=2 AND h.h2=1 AND h.h3=t.h3 ORDER BY h.num0`, [book.id]),reports);
    await query("UPDATE books SET content_lastmod=NOW() WHERE id=?", [book.id]);
  }
  await db.commit();
} finally {
  await db.end();
}

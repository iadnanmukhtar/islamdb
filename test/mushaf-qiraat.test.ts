import assert from "node:assert/strict";
import test from "node:test";
import type { Request } from "express";


process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { quranResource } = await import("../server/features/quran/quran.js");
const { pool } = await import("../server/db.js");
const getPage = (page: string) =>
  quranResource({ path: "/mushaf-qiraat/" + page, query: {} } as Request);

test("every Mushaf page returns its own Qira’at notes and source attribution", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  const meta = {title:"Test"};
  const entryFor = (page:number) => ({page,sourcePage:page+8,farsh:[String(page)],usul:[]});
  t.mock.method(pool, "execute", async (sql:string, params:string[]) =>
    sql.includes("FROM quranpedia_records") ? [[{meta,payload:entryFor(Number(params[1]))}]] : [[]]);
  for (let page=1;page<=604;page++) {
    assert.deepEqual(await getPage(String(page)), {meta,...entryFor(page)});
  }
});

test("Mushaf Qira’at requires a single valid page number", async () => {
  for (const page of ["0", "605", "1.5", "abc"]) {
    await assert.rejects(getPage(page), { status: 400 });
  }
  for (const page of ["", "1/2"]) {
    await assert.rejects(getPage(page), { status: 404 });
  }
});

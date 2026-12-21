import assert from "node:assert/strict";
import test from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { queryRequest } = await import("../server/slowQuery.js");
const { reader } = await import("../server/features/reader/reader.js");

const read = (path: string, size: number, offset = 0) =>
  queryRequest.run({ url: path, freshReader: true }, () => reader(path.split("/"), { size, offset }));
const book = { id: 0, alias: "quran", type: "quran" };

test("numeric Quran subsection pages select their inclusive ayah range before pagination", async t => {
  const heading = { id: 10, level: 3, h1: 1, h2: 1, h3: 1, start: "1:0", end: "1:5" };
  const verses = Array.from({ length: 6 }, (_, n) => ({ num: "1:" + n, h3: null }));
  t.mock.method(pool, "execute", async (sql: string, params: unknown[]) => {
    if (sql.includes("FROM books b")) return [[book]];
    if (sql.includes("FROM toc t")) {
      assert.deepEqual(params.slice(0, 4), [0, "1", "1", "1"]);
      return [params[4] === 3 ? [heading] : []];
    }
    assert.match(sql, /WHERE t\.bookId=\? AND t\.h1=\? AND t\.h2=\? AND t\.numInChapter BETWEEN \? AND \?/);
    assert.deepEqual(params, [0, "1", "1", 0, 5]);
    const [, size, offset] = /ORDER BY t\.numInChapter,t\.ordinal,t\.id LIMIT (\d+) OFFSET (\d+)/.exec(sql)!;
    return [verses.slice(Number(offset), Number(offset) + Number(size))];
  });
  const expected = { book, heading, headings: { items: [], nextOffset: null } };
  assert.deepEqual(await read("quran/1/1/1", 4), { ...expected, items: verses.slice(0, 4), nextOffset: 4 });
  assert.deepEqual(await read("quran/1/1/1", 4, 4), { ...expected, items: verses.slice(4), nextOffset: null });
});

test("numeric Quran passage pages list subsections by H3 even if IDs and ordinals disagree", async t => {
  const heading = { id: 1, level: 2, h1: 10, h2: 2, start: "10:11", end: "10:20" };
  const children = [{ id: 4, h3: 1 }, { id: 9, h3: 2 }, { id: 7, h3: 3 }];
  t.mock.method(pool, "execute", async (sql: string, params: unknown[]) => {
    if (sql.includes("FROM books b")) return [[book]];
    if (sql.includes("FROM toc t")) {
      if (params[3] === 2) return [[heading]];
      assert.deepEqual(params, [0, "10", "2", 3]);
      assert.match(sql, /ORDER BY t\.h1,t\.h2,t\.level,t\.h3,t\.ordinal,t\.id/);
      return [children];
    }
    assert.deepEqual(params, [0, "10", "2"]);
    assert.match(sql, /WHERE t\.bookId=\? AND t\.h1=\? AND t\.h2=\? ORDER BY/);
    return [[]];
  });
  assert.deepEqual(await read("quran/10/2", 25), {
    book, heading, headings: { items: children, nextOffset: null }, items: [], nextOffset: null,
  });
});

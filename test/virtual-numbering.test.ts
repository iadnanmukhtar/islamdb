import assert from "node:assert/strict";
import test from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { pool } = await import("../server/db.js");
const { default: editing, nextVirtualNumber } =
  await import("../server/features/hadith/services/VirtualHadithEditing.js");

test("virtual inserts skip occupied references without creating digit tails", () => {
  const next = (num: string, ...existing: string[]) =>
    nextVirtualNumber(num, new Set([num, ...existing]));
  assert.equal(next("86"), "86a");
  assert.equal(next("86", "86a", "86b"), "86c");
  assert.equal(next("139a", "139b"), "139c");
  assert.equal(next("264b"), "264c");
  assert.equal(next("123z"), "123aa");
  assert.equal(next("123az", "123ba"), "123bb");
  assert.equal(next("1", "1-2"), "1-3");
  assert.equal(next("47-2", "47-3"), "47-4");
  assert.throws(() => next("123456789012345"), { status: 409 });
});

test("renumbering locks the collection, checks siblings, and preserves source memberships", async t => {
  let locked = false;
  let commits = 0, rollbacks = 0;
  const writes: unknown[][] = [];
  t.mock.method(pool, "getConnection", async () => ({
    async beginTransaction() { locked = false; },
    async query(sql: string, args: unknown[]) {
      if (sql.includes("FROM books b")) {
        assert.match(sql, /FOR UPDATE/);
        locked = true;
        return [[{ id: 61, alias: "riyad", virtual: 1 }]];
      }
      assert(locked);
      if (sql.startsWith("SELECT hadithId")) return [[{ hadithId: 114173 }]];
      if (sql.includes("id<>?")) {
        assert.match(sql, /bookId=\? AND num=\? AND id<>\?/);
        assert.equal(args[0], 61);
        assert.equal(args[2], 65694);
        return [args[1] === "861" ? [{ id: 71871 }] : []];
      }
      if (sql.startsWith("SELECT id,books")) return [[{ id: 114173, books: "{riyad}{other}" }]];
      assert.match(sql, /^UPDATE hadiths/);
      writes.push(args);
      return [{ affectedRows: 1 }];
    },
    async rollback() { rollbacks++; },
    async commit() { commits++; },
    release() {},
  }));
  const edit = (num: string) => editing.editNumber(65694, "num", num, "editor");
  await assert.rejects(edit("139a1"), { status: 400 });
  await assert.rejects(edit("٢٦٤b1"), { status: 400 });
  await assert.rejects(edit(""), { status: 400 });
  await assert.rejects(edit("1-2a"), { status: 400 });
  await assert.rejects(edit("1234567890123456"), { status: 400 });
  await assert.rejects(editing.editNumber(65694, "num0", "86a", "editor"), { status: 400 });
  await assert.rejects(edit("٨٦١"), { status: 409 });
  assert.equal(rollbacks, 1);
  assert.deepEqual(writes, []);
  const result = await edit("٨٦");
  assert.deepEqual(result.hadithIds, [114173]);
  assert.deepEqual(writes[0], ["editor", "num", "86", 65694]);
  assert.deepEqual(writes[1], ["{riyad}{other}", 114173, "{riyad}{other}"]);
  await editing.editNumber(65694, "num0", "86.001", "editor");
  assert.deepEqual(writes[2], ["editor", "num0", "86.001", 65694]);
  assert.equal(commits, 2);
});

test("mixed books reserve physical and linked numbers under the same book lock", async t => {
  const writes: unknown[][] = [];
  t.mock.method(pool, "getConnection", async () => ({
    async beginTransaction() {},
    async query(sql: string, args: unknown[]) {
      if (sql.includes("FROM books")) {
        assert.match(sql, /FOR UPDATE/);
        return [[{id: 9, virtual: 0}]];
      }
      if (sql.startsWith("SELECT hadithId")) return [[{hadithId: 12}]];
      if (sql.includes("id<>?")) return [[]];
      if (sql.includes("FROM hadiths_virtual")) return [[{id: 3}]];
      if (sql.includes("FROM hadiths ")) return [[{id: 3}]];
      writes.push(args);
      return [{affectedRows:1}];
    },
    async rollback() {}, async commit() {}, release() {},
  }));
  await assert.rejects(editing.editNumber(3,"num","2","editor"), {status:409});
  await assert.rejects(editing.editSourceNumber(3,"2a","editor"), {status:409});
  assert.deepEqual(writes, []);
});

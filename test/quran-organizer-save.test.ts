import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { PoolConnection } from "mysql2/promise";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { pool } = await import("../server/db.js");
const { editPassages, writePassages, savePassages, savePassageAction } = await import("../server/features/quran/passageEditing.js");
const { studyOutline } = await import("../server/features/quran/studyOutline.js");
const { default: mushaf } = await import("../server/features/quran/services/QuranMushaf.js");
const { insertHeadingInteraction } = await import("../server/features/community/interactionTarget.js");

test("Study reads current headings and both adjacent passage links in one snapshot", async t => {
  const adjacent = (h1: number) => ({ h1, title: null, title_en: "Surah " + h1, end: h1 + ":7", lastSection: h1 + 1 });
  const chapter = { level: 1, h1: 2, intro: "Current introduction" };
  const passage = { level: 2, h1: 2, h2: 1 };
  let queries = 0;
  t.mock.method(pool, "execute", async (sql: string, args: number[]) => {
    queries++;
    assert.deepEqual(args, [2, 2, 1, 3]);
    assert.match(sql, /MAX\(s\.h2\).*s\.h1=t\.h1/);
    assert.match(sql, /t\.level=1 AND t\.h1 BETWEEN 1 AND 114 AND t\.h1 IN/);
    return [[{ ...adjacent(1), level: 1, intro: "Previous" }, { ...chapter, lastSection: null },
      { ...passage, lastSection: null }, { ...adjacent(3), level: 1, intro: "Next" }]];
  });
  assert.deepEqual(await studyOutline(2), {
    chapter, headings: [passage], previousChapter: adjacent(1), nextChapter: adjacent(3),
  });
  assert.equal(queries, 1);
});

test("Mushaf repairs verify the exact page and reject missing or overlapping source lines before writing", async () => {
  const heading = { surah: 2, h2: 1, start_ayah: 1, global_word_id: 35 as number | null };
  const lines = [{ first_word_id: 35, last_word_id: 40, page_number: 2 }];
  let page = 1, writes = 0, ignoreUpdate = false;
  const conn = { query: async (sql: string, params?: unknown[]) => {
    if (sql.includes("FROM toc heading")) {
      assert.match(sql, /LEFT JOIN quran_mushaf_words/);
      return [[heading]];
    }
    if (sql.includes("FROM quran_mushaf_pages")) return [lines];
    if (sql.includes("FROM quran_mushaf_sections") && sql.startsWith("SELECT")) {
      assert.match(sql, /FOR UPDATE/);
      return [[{ ...heading, page_number: page }]];
    }
    writes++;
    if (sql.startsWith("INSERT")) {
      assert.deepEqual(params, [[[2, 1, 1, 2]]]);
      if (!ignoreUpdate) page = 2;
    } else assert.match(sql, /^DELETE FROM quran_mushaf_sections WHERE surah IN/);
  } } as unknown as PoolConnection;
  const verify = () => mushaf.writeSectionMappings(conn, [2]);
  assert.equal(await verify(), 1);
  assert.equal(page, 2);
  await verify();
  assert.equal(writes, 2);
  for (const word of [null, 34]) {
    heading.global_word_id = word;
    await assert.rejects(verify(), /Expected one Mushaf line/);
  }
  heading.global_word_id = 35;
  lines.push({ first_word_id: 30, last_word_id: 35, page_number: 1 });
  await assert.rejects(verify(), /Expected one Mushaf line/);
  assert.equal(writes, 2);
  lines.pop();
  page = 1;
  ignoreUpdate = true;
  await assert.rejects(verify(), /Could not verify Mushaf/);
});

test("heading likes and comments cannot attach to a passage removed during submission", async t => {
  const calls: string[] = [];
  let exists = false;
  t.mock.method(pool, "getConnection", async () => ({
    beginTransaction: async () => calls.push("begin"),
    execute: async (sql: string, args: unknown[]) => {
      assert.match(sql, /FROM toc WHERE id=\? FOR SHARE/);
      assert.deepEqual(args, [7]);
      calls.push("lock");
      return [exists ? [{ id: 7 }] : []];
    },
    query: async (sql: string) => {
      calls.push(sql);
      if (sql === "failed") throw Error("Insert failed");
      return [{ insertId: 12 }];
    },
    commit: async () => calls.push("commit"),
    rollback: async () => calls.push("rollback"),
    release: () => calls.push("release"),
  }));
  assert.equal(await insertHeadingInteraction(7, "like"), undefined);
  assert.deepEqual(calls.splice(0), ["begin", "lock", "commit", "release"]);
  exists = true;
  assert.equal((await insertHeadingInteraction(7, "comment"))?.insertId, 12);
  assert.deepEqual(calls.splice(0), ["begin", "lock", "comment", "commit", "release"]);
  await assert.rejects(insertHeadingInteraction(7, "failed"), /Insert failed/);
  assert.deepEqual(calls, ["begin", "lock", "failed", "rollback", "release"]);
});

function fixture(t: TestContext) {
  function heading(id: number, h1: number, h2: number | null, h3: number | null, start: number, end: number) {
    return {
      id, h1, h2, h3, level: h3 ? 3 : h2 ? 2 : 1, ordinal: (h1 - 113) * 3 + 1 + Number(h2),
      start: h1 + ":" + start, end: h1 + ":" + end, start0: (h1 * 1000 + start) / 1000, end0: (h1 * 1000 + end) / 1000,
      count: end - start + 1, surah_ayahs: h2 ? null : end, title: null, title_en: "Heading " + id,
      intro: null as string | null, intro_en: null,
    };
  }
  const toc = [
    heading(1, 113, null, null, 1, 5), heading(2, 113, 1, null, 1, 3), heading(3, 113, 2, null, 4, 5),
    heading(4, 114, null, null, 1, 6), heading(5, 114, 1, null, 1, 4),
    heading(6, 114, 1, 1, 1, 2), heading(7, 114, 1, 2, 3, 4), heading(8, 114, 2, null, 5, 6),
  ];
  const orderHeadings = () => toc.sort((a, b) => a.h1 - b.h1 || Number(a.h2) - Number(b.h2) ||
    a.level - b.level || Number(a.h3) - Number(b.h3) || a.ordinal - b.ordinal || a.id - b.id);
  const verses = Array.from({ length: 11 }, (_, i) => {
    const h1 = i < 5 ? 113 : 114;
    const n = i < 5 ? i + 1 : i - 4;
    const h2 = n <= (h1 === 113 ? 3 : 4) ? 1 : 2;
    return {
      id: 10 + i, h1, h2, h3: null, num: h1 + ":" + n, num0: (h1 * 1000 + n) / 1000,
      numInChapter: n, tocId: h1 === 113 ? h2 + 1 : h2 === 1 ? 5 : 8, ordinal: 6227 + i,
    };
  });
  const writes: number[] = [];
  const options = { ignoreRepair: false, attached: false, ignoreTriggerRepair: false, foreignMember: false, ignoreStaging: false };
  // hadiths_BEFORE_UPDATE looks up the first row by global ordinal alone,
  // then computes the count before the incoming ayah has joined the group.
  // Every original positive ordinal here is shared with another book.
  const otherBook = new Set(verses.map(v => v.ordinal));
  const trigger = { affected: new Set<number>(), unrelated: 0 };
  function beforeLinkChange(tocId: number) {
    const members = verses.filter(v => v.tocId === tocId).sort((a, b) => a.ordinal - b.ordinal);
    const first = members[0];
    if (!first) return;
    if (otherBook.has(first.ordinal)) trigger.unrelated++;
    const parent = toc.find(h => h.id === tocId)!;
    Object.assign(parent, { start: first.num, start0: first.num0, count: members.length });
    trigger.affected.add(tocId);
  }
  t.mock.method(pool, "execute", async (sql: string, args: unknown[]) => {
    if (sql.startsWith("SELECT h1 FROM toc")) return [toc.filter(row => String(row.id) === args[0] && row.level > 1)];
    assert.match(sql, /^SELECT t\.id/);
    return [structuredClone(toc.filter(row => row.h1 === 114))];
  });
  const conn = {
    async query(sql: string, args: any[]) {
      if (sql.startsWith("SELECT id FROM books")) {
        assert.match(sql, /FOR UPDATE/);
        return [[{ id: 0 }]];
      }
      if (sql.startsWith("SELECT t.id")) {
        assert.deepEqual(args, [[113, 114]]);
        assert.match(sql, /FOR UPDATE/);
        return [structuredClone(toc)];
      }
      if (sql.startsWith("SELECT ordinal")) return [[]];
      if (sql.startsWith("SELECT hadithId")) return [options.attached ? [{ hadithId: 7 }] : []];
      if (sql.startsWith("SELECT tocId FROM hadiths")) {
        assert.match(sql, /bookId<>0 OR num IS NULL OR num NOT IN \(\?\).*FOR UPDATE/);
        return [verses.filter(v => args[0].includes(v.tocId) && !args[1].includes(v.num))];
      }
      if (sql.startsWith("DELETE FROM toc")) {
        for (const id of args[1]) toc.splice(toc.findIndex(h => h.id === Number(id)), 1);
        return [{}];
      }
      if (sql.startsWith("INSERT INTO toc")) {
        const fields = [...sql.split("VALUES")[0].matchAll(/`(\w+)`/g)].map(m => m[1]);
        for (const values of args[0]) {
          const row = Object.fromEntries(fields.map((f, i) => [f, values[i]]));
          writes.push(row.id);
          Object.assign(toc.find(h => h.id === row.id)!, row);
        }
        orderHeadings();
        return [{}];
      }
      if (sql.startsWith("SELECT id,num")) {
        const [surahs, refs] = args;
        return [structuredClone(verses.filter(v => surahs.includes(v.h1) || refs.includes(v.num)))];
      }
      if (sql.startsWith("SELECT id FROM hadiths WHERE ordinal<0")) {
        assert.match(sql, /FOR UPDATE/);
        return [verses.filter(v => v.ordinal < 0)];
      }
      if (sql.startsWith("SELECT id,tocId FROM hadiths")) {
        const members = verses.filter(v => args[0].includes(v.tocId)).map(({ id, tocId }) => ({ id, tocId }));
        if (options.foreignMember) members.push({ id: 999, tocId: args[0][0] });
        return [members];
      }
      if (sql.startsWith("UPDATE hadiths SET ordinal=-id")) {
        assert.match(sql, /WHERE bookId=0 AND id IN/);
        if (!options.ignoreStaging) for (const v of verses) if (args[0].includes(v.id)) v.ordinal = -v.id;
        return [{}];
      }
      throw Error(sql);
    },
    async execute(sql: string, args: [string, boolean?]) {
      if (sql.startsWith("UPDATE books")) return [{}];
      if (sql.startsWith("UPDATE toc")) {
        assert.match(sql, /t\.start=r\.ref,t\.start0=r\.sortRef,t\.count=r\.total/);
        if (!options.ignoreTriggerRepair) for (const restored of JSON.parse(args[0]))
          Object.assign(toc.find(row => row.id === restored.id)!, restored);
        return [{}];
      }
      assert.match(sql, /^UPDATE hadiths/);
      if (!options.ignoreRepair) for (const row of JSON.parse(args[0])) {
        const v = verses.find(v => row.id === v.id)!;
        if (sql.includes("h.tocId=r.tocId")) {
          if (row.tocId !== v.tocId) beforeLinkChange(row.tocId);
          Object.assign(v, {
            h1: row.surah, h2: row.h2, h3: null, numInChapter: row.ayah, num0: (row.surah * 1000 + row.ayah) / 1000,
            tocId: row.tocId,
          });
        }
        if (!args[1]) v.ordinal = row.ordinal;
      }
      return [{}];
    },
  } as unknown as PoolConnection;
  t.mock.method(mushaf, "writeSectionMappings", async (connection: PoolConnection, scope?: number[]) => {
    assert.equal(connection, conn);
    assert.deepEqual(scope, [113, 114]);
    return toc.filter(h => h.level === 2).length;
  });
  return { conn, toc, verses, writes, trigger, options, orderHeadings, save: (changes: unknown) => writePassages(conn, 114, changes, "editor") };
}

test("reparent a titled subsection and repair neighboring passage ends, links and verse order", async t => {
  const { toc, verses, trigger, save } = fixture(t);
  const draft = await editPassages(114);
  toc[0].end = "113:4";
  toc[1].end = "113:5";
  verses[4].tocId = 2;
  verses[4].ordinal = 6232;
  const [moved] = draft.headings.splice(2, 1);
  draft.headings.splice(3, 0, moved);
  draft.headings[0].end = 2;
  draft.headings[2].start = 3;
  moved.end = 6;
  moved.title = "العنوان";
  const scope = await save(draft);
  assert.deepEqual(scope.intro, ["1", "2", "3", "4", "5", "6", "7", "8"]);
  assert.deepEqual(toc.map(h => h.id), [1, 2, 3, 4, 5, 6, 8, 7]);
  assert.equal(toc.at(-1)!.title, "العنوان");
  assert.equal(toc.at(-1)!.h3, 1);
  assert.equal(toc[0].end, "113:5");
  assert.equal(toc[1].end, "113:3");
  assert.deepEqual([...trigger.affected].sort(), [3, 8]);
  assert.equal(trigger.unrelated, 0);
  assert.deepEqual(toc.filter(h => h.level === 2).map(h => [h.start, h.count]), [
    ["113:1", 3], ["113:4", 2], ["114:1", 2], ["114:3", 4],
  ]);
  assert.deepEqual(verses.map(v => v.tocId), [2, 2, 2, 3, 3, 5, 5, 8, 8, 8, 8]);
  assert.deepEqual(verses.map(v => v.ordinal), verses.map((_, i) => 6227 + i));
});

test("require the current revision, valid coverage, matching IDs and explicit removals", async t => {
  const { save, writes, options } = fixture(t);
  const draft = await editPassages(114);
  await assert.rejects(save({ ...draft, revision: "old" }), { status: 409 });
  draft.headings[0].end = 5;
  await assert.rejects(save(draft), { status: 400 });
  draft.headings[0].end = 4;
  draft.headings[2].id = "2";
  await assert.rejects(save(draft), /does not belong/);
  draft.headings.splice(2, 1);
  draft.headings[1].end = 4;
  await assert.rejects(save(draft), /Confirm every/);
  const remove = { ...draft, removed: ["7"] };
  options.attached = true;
  await assert.rejects(save(remove), /attached content/);
  assert.deepEqual(writes, []);
  options.attached = false;
  await save(remove);
  assert.deepEqual(writes, [6]);
});

test("promotion into an empty destination isolates subsequent moves and restores every ordinal", async t => {
  const { toc, verses, trigger, save } = fixture(t);
  const draft = await editPassages(114);
  draft.headings[0].end = 2;
  draft.headings[2].level = 2;
  await save(draft);
  assert.deepEqual([...trigger.affected], [7]);
  assert.equal(trigger.unrelated, 0);
  assert.deepEqual(verses.slice(-6).map(v => [v.tocId, v.h2]), [[5, 1], [5, 1], [7, 2], [7, 2], [8, 3], [8, 3]]);
  assert.deepEqual(verses.map(v => v.ordinal), verses.map((_, i) => 6227 + i));
  assert.equal(toc[6].level, 2);
  assert.equal(toc[6].count, 2);
});

test("swapping H2s keeps their identities, child order and verse sequence even when all original members leave", async t => {
  const { toc, verses, trigger, save } = fixture(t);
  const draft = await editPassages(114);
  const [first, a, b, second] = draft.headings;
  draft.headings = [
    { ...second, start: 1, end: 2 }, { ...first, start: 3, end: 6 },
    { ...a, start: 3, end: 4 }, { ...b, start: 5, end: 6 },
  ];
  await save(draft);
  assert.deepEqual(toc.slice(-4).map(h => [h.id, h.h2, h.h3]), [[8, 1, null], [5, 2, null], [6, 2, 1], [7, 2, 2]]);
  assert.deepEqual([...trigger.affected].sort(), [5, 8]);
  assert.equal(trigger.unrelated, 0);
  assert.deepEqual(verses.slice(-6).map(v => v.tocId), [8, 8, 5, 5, 5, 5]);
  assert.deepEqual(verses.map(v => v.ordinal), verses.map((_, i) => 6227 + i));
});

test("occupied staging ordinals, unrelated members and ignored trigger corrections fail verification", async t => {
  const { options, save, verses } = fixture(t);
  const draft = await editPassages(114);
  verses[4].tocId = 2;
  verses[2].ordinal = -12;
  await assert.rejects(save(draft), /positions are occupied/);
  verses[2].ordinal = 6229;
  options.foreignMember = true;
  await assert.rejects(save(draft), /outside its surah/);
  options.foreignMember = false;
  options.ignoreStaging = true;
  await assert.rejects(save(draft), /isolate moving verses/);
  options.ignoreStaging = false;
  options.ignoreTriggerRepair = true;
  await assert.rejects(save(draft), /Heading changes detected/);
});

function unavailableQueue(t: TestContext, conn: PoolConnection) {
  const events: string[] = [];
  t.mock.method(mushaf, "ensureSectionTable", async () => {});
  t.mock.method(pool, "query", async () => [{}]);
  t.mock.method(pool, "getConnection", async () => conn);
  const execute = conn.execute.bind(conn);
  Object.assign(conn, {
    beginTransaction: async () => events.push("begin"),
    commit: async () => events.push("commit"),
    rollback: async () => events.push("rollback"),
    release: () => events.push("release"),
    async execute(sql: string, params: string[]) {
      if (sql.startsWith("INSERT INTO islamdb_content_index_jobs")) {
        const { selector, before } = JSON.parse(params[1]);
        assert.equal(selector.kind, "quranPassages");
        assert.equal(selector.id, "114");
        assert.deepEqual(before.intro, ["1", "2", "3", "4", "5", "6", "7", "8"]);
        events.push("queue");
        throw Error("queue unavailable");
      }
      if (sql.startsWith("UPDATE books")) events.push("revision");
      return execute(sql, params);
    },
  });
  return events;
}

test("a passage change cannot commit without a durable index check for the same surah", async t => {
  const { conn } = fixture(t);
  const draft = await editPassages(114);
  draft.headings[0].title_en = "Updated title";
  const events = unavailableQueue(t, conn);
  await assert.rejects(savePassages(114, draft, "editor"), /queue unavailable/);
  assert.deepEqual(events, ["begin", "revision", "queue", "rollback", "release"]);
});

test("a generated introduction cannot overwrite a moved passage or bypass the durable index job", async t => {
  const { conn, toc, writes } = fixture(t);
  const events = unavailableQueue(t, conn);
  const { default: revision } = await import("../server/features/reader/services/ContentRevision.js");
  let moved = true;
  t.mock.method(revision, "prepare", async (type: string, id: string) => {
    assert.equal(type, "toc");
    assert.equal(id, "7");
    assert.deepEqual(events, []);
    if (moved) {
      toc[5].end = "114:1";
      toc[6].start = "114:2";
    }
    return { source: { intro: null, intro_en: null }, fields: { intro: "مقدمة", intro_en: "Introduction" } };
  });
  assert.equal(await savePassageAction("4", "toc.revise", "editor"), undefined);
  const revise = () => savePassageAction("7", "toc.revise", "editor");
  await assert.rejects(revise(), { status: 409 });
  assert.deepEqual(events.splice(0), ["begin", "rollback", "release"]);
  assert.deepEqual(writes, []);
  moved = false;
  await assert.rejects(revise(), /queue unavailable/);
  assert.deepEqual(events, ["begin", "revision", "queue", "rollback", "release"]);
  assert.equal(toc[6].intro, "مقدمة");
  assert.equal(toc[6].intro_en, "Introduction");
});

test("an inline introduction edit survives the same integrity and conflict checks", async t => {
  const { conn, toc, writes } = fixture(t);
  const inline = { id: "5", fields: [{ field: "intro" as const, original: null, value: "النص" }] };
  await writePassages(conn, 114, undefined, "editor", inline);
  assert.equal(toc[4].intro, "النص");
  assert.deepEqual(writes, [5]);
  inline.fields[0].value = "stale";
  await assert.rejects(writePassages(conn, 114, undefined, "editor", inline), { status: 409 });
});

test("missing ayat, duplicated references or an ignored repair abort the transaction", async t => {
  const { verses, options, save } = fixture(t);
  const draft = await editPassages(114);
  verses[0].tocId = 9;
  options.ignoreRepair = true;
  await assert.rejects(save(draft), /inconsistent after repair/);
  verses.pop();
  await assert.rejects(save(draft), /Missing or repeated/);
  verses.push(verses[0]);
  await assert.rejects(save(draft), /Missing or repeated/);
});

test("a distant ayah cannot be orphaned when its erroneous target is removed", async t => {
  const { verses, toc, save, writes } = fixture(t);
  const draft = await editPassages(114);
  draft.headings.splice(2, 1);
  draft.headings[1].end = 4;
  verses.push({ ...verses[0], id: 30, num: "1:1", h1: 1, ordinal: 2, tocId: 7 });
  await assert.rejects(save({ ...draft, removed: ["7"] }), /Surah 114 .*outside its surah/);
  assert.ok(toc.some(h => h.id === 7));
  assert.deepEqual(writes, []);
});

test("a local ayah with a distant h1 is repaired using its canonical reference", async t => {
  const { verses, save } = fixture(t);
  const draft = await editPassages(114);
  const local = { ...verses[0] };
  Object.assign(verses[0], { h1: 1, num0: 1.003, numInChapter: 3 });
  await save(draft);
  assert.deepEqual(verses[0], local);
});

test("recovery reserves space for children, repairs ranks and keeps stable heading IDs and ordinal slots", async t => {
  const { toc, writes, save } = fixture(t);
  // 114:2 cannot start a second H2 while the first has two subsections.
  toc[7].start = "114:2";
  toc[6].start = "114:1";
  toc[6].h3 = 5;
  toc[2].start = "113:30";
  toc[2].start0 = 113.030;
  const draft = await editPassages(114);
  assert.deepEqual(draft.headings.map(h => [h.start, h.end]), [[1, 4], [1, 2], [3, 4], [5, 6]]);
  await save(draft);
  assert.deepEqual(writes, [3, 7, 8]);
  assert.equal(toc[2].start, "113:4");
  assert.equal(toc[6].h3, 2);
  assert.deepEqual(toc.map(row => row.ordinal), [1, 2, 3, 4, 5, 5, 5, 6]);
});

test("intact references repair swapped H2 ranks and misplaced, reversed H3s without moving ayat", async t => {
  const { toc, verses, writes, orderHeadings, save } = fixture(t);
  const outline = () => toc.map(({ id, h2, h3, start, end }) => [id, h2, h3, start, end]);
  const originals = { outline: outline(), verses: structuredClone(verses) };
  [toc[1].h2, toc[2].h2] = [2, 1];
  toc[5].h2 = toc[6].h2 = 2;
  [toc[5].h3, toc[6].h3] = [2, 1];
  orderHeadings();
  const draft = await editPassages(114);
  assert.deepEqual(draft.headings.map(h => h.id), ["5", "6", "7", "8"]);
  await save(draft);
  assert.deepEqual(writes, [2, 3, 6, 7]);
  assert.deepEqual(verses, originals.verses);
  assert.deepEqual(outline(), originals.outline);
});

test("one plausible but damaged start cannot outweigh matching references in either surah", async t => {
  const { toc, verses, writes, save } = fixture(t);
  const originals = structuredClone(verses);
  toc[2].start = "113:2";
  toc[6].start = "114:2";
  const draft = await editPassages(114);
  assert.deepEqual(draft.headings.map(h => [h.start, h.end]), [[1, 4], [1, 2], [3, 4], [5, 6]]);
  await save(draft);
  assert.deepEqual(writes, [3, 7]);
  assert.equal(toc[2].start, "113:4");
  assert.equal(toc[6].start, "114:3");
  assert.deepEqual(verses, originals);
});

test("equally supported boundaries in a neighboring surah abort before writing", async t => {
  const { toc, writes, save } = fixture(t);
  const draft = await editPassages(114);
  toc[2].start = "113:2";
  toc[2].start0 = 113.002;
  await assert.rejects(save(draft), /Surah 113.*Cannot recover the start of heading 3/);
  assert.deepEqual(writes, []);
});

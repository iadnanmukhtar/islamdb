import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cacheCorpus, corpusKey, invalidateCorpus, invalidateCorpusTags } from "../server/http/corpusCache.js";
import { readerBodyTags, contentEditTags, readerResponseTags } from "../shared/reader-body-tags.js";
import { emptyEditScope } from "../server/features/search/editScope.js";
import { batchBodyTags, bodyEditTags, bodyIndexScope, bodyOnly, isBodyRevision, readableBody } from "../server/features/search/bodyEdit.js";

test("article membership changes refresh introduction chapters, redirects and reader boundaries", () => {
  const edit = contentEditTags(["heading:77"]);
  const affected = (tags: string[]) => tags.some(tag => edit.includes(tag));
  for (const book of ["hisn", "sharh/sharh-hisn", "quran/yusuf-ali", "quran/tafsir/easy-tajwid"]) {
    const path = book + "/introduction";
    const chapter = {items: [{id: 42, intro_en: "Preface"}]};
    assert(affected(readerBodyTags(chapter, ["page", path.split("/")])));
    assert(affected(readerResponseTags("/pages/" + path + "?offset=1", {items: []})));
    assert(affected(readerBodyTags({canonicalHref: "/" + path + "/1"})));
  }
  for (const link of [null, "/hisn/introduction"]) {
    assert(affected(readerBodyTags({heading: {}, previous: link, next: "/hisn/1/2"})));
    assert(affected(readerBodyTags({heading: {}, previous: "/hisn/22/1", next: link})));
  }
  for (const prev of [null, "/sharh/sharh-hisn/introduction"])
    assert(affected(readerBodyTags({kind: "hadith", navigation: {prev}})));
  assert(!affected(readerBodyTags({heading: {}, previous: "/hisn/1/1", next: "/hisn/1/3"})));
  assert(!affected(readerBodyTags({kind: "hadith", navigation: {prev: "/sharh/sharh-hisn/bukhari:6314"}})));
});

test("revising one hadith refreshes its cached pages and preserves unrelated pages", async t => {
  assert.equal(isBodyRevision("item", "hadith.revise"), true);
  assert.equal(isBodyRevision("item", "hadith.tocId"), false);
  const dir = await mkdtemp(join(tmpdir(), "hadith-revision-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const read = (key: string, ids: {id: string; sourceHadithId?: string}, body: string) =>
    cacheCorpus(dir, [key], async () => ({ ...ids, body }), undefined, readerBodyTags);
  const source = { id: "59788" };
  const virtual = { id: "430", sourceHadithId: source.id };
  const other = { id: "10" };
  await read("source", source, "old");
  await read("virtual-copy", virtual, "old");
  await read("other", other, "warm");
  await invalidateCorpus(dir, "item:59788");
  assert.equal((await read("source", source, "revised")).body, "revised");
  assert.equal((await read("virtual-copy", virtual, "revised")).body, "revised");
  assert.equal((await read("other", other, "rebuilt")).body, "warm");
});

test("body edits fence affected HTML and API builds, preserving siblings and old warm entries", async t => {
  const dir = await mkdtemp(join(tmpdir(), "body-edit-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const explanation = (id: string) => ({items:[{id, parentBook:"bukhari", text_en:"translation"}], kind:"hadith"});
  const original = explanation("99904");
  const other = explanation("10000");
  const read = (key: string, data: typeof other) =>
    cacheCorpus(dir, [key], async () => data, undefined, readerBodyTags, true);
  const unexpected = () => { throw Error("unexpected rebuild"); };
  await cacheCorpus(dir, ["sibling"], async () => other);
  await cacheCorpus(dir, ["legacy-edited"], async () => original);
  await read("edited", original);
  await cacheCorpus(dir, ["html"], async () => "old html", undefined, () => ["sharh:99904"]);
  let start!: () => void;
  let finish!: (value: typeof original) => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const result = new Promise<typeof original>(resolve => { finish = resolve; });
  const render = cacheCorpus(dir, ["inflight"], () => { start(); return result; }, undefined, readerBodyTags);
  await started;
  await invalidateCorpus(dir, "sharh:99904");
  const later = read("inflight", explanation("90000"));
  finish(original);
  await render;
  assert.deepEqual(await later, explanation("90000"));
  const edited = explanation("99904");
  edited.items[0].text_en = "edited translation";
  for (const key of ["edited", "legacy-edited"]) assert.deepEqual(await read(key, edited), edited);
  assert.equal(await cacheCorpus(dir, ["html"], async () => "new html", undefined, () => ["sharh:99904"]), "new html");
  assert.deepEqual(await cacheCorpus(dir, ["sibling"], unexpected, undefined, readerBodyTags, true), other);
  assert.deepEqual(readerBodyTags({kind:"heading",items:original.items}), ["headingSharh:99904"]);
  assert.deepEqual(readerBodyTags({explanations:[{id:"99904",text:"",page_num:null}]}), ["sharh:99904"]);
  assert.deepEqual(readerBodyTags([{id:10,stamp:"a"}], ["tafsir-members"]), ["commentary:10"]);
  assert.deepEqual(readerBodyTags({ items: [{ explanations: [{ id: "123", sourceBookId: 8, hasEnglish: "0", hasArabic: "1" }] }] }), ["sharh:123"]);
  assert.deepEqual(readerBodyTags([{id:10,href:"/sharh/example/bukhari:182"}]), []);
  const outline = ["outline", 7];
  const linkOnly = () => cacheCorpus(dir, outline, async () => 1);
  await linkOnly();
  await invalidateCorpusTags(dir, ["key:" + corpusKey(outline, false), "sharh:99904"]);
  assert.equal(await cacheCorpus(dir, outline, async () => 2), 2);
  assert.deepEqual(await cacheCorpus(dir, ["sibling"], unexpected, undefined, readerBodyTags, true), other);
  assert.equal(bodyOnly("item", ["title", "title_en", "footnote", "chain_en"]), true);
  assert.equal(bodyOnly("sharh", ["text_en"]), true);
  assert.equal(bodyOnly("heading", ["intro_en","title"]), false);
  const scope = await bodyIndexScope("sharh", "99904");
  assert.deepEqual(scope.sharh, ["99904"]);
  assert.deepEqual(Object.values(scope).flat(), ["99904"]);
});

test("separate cache directories keep independent entries and invalidations", async t => {
  const root = await mkdtemp(join(tmpdir(), "corpus-stores-"));
  t.after(() => rm(root, {recursive:true, force:true}));
  const read = (store: string, value: string) =>
    cacheCorpus(join(root, store), ["same"], async () => value, undefined, () => ["item:1"]);
  assert.equal(await read("a", "first"), "first");
  assert.equal(await read("b", "second"), "second");
  await invalidateCorpus(join(root, "a"), "item:1");
  assert.equal(await read("b", "unexpected rebuild"), "second");
  assert.equal(await read("a", "updated"), "updated");
});

test("an explicit key flush fences a pending render without cooling its sibling", async t => {
  const dir = await mkdtemp(join(tmpdir(), "flush-render-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const read = (page: string, build: () => Promise<string>) =>
    cacheCorpus(dir, [page], build, undefined, () => []);
  await read("sibling", async () => "untouched");
  let markClaimed!: () => void;
  let finish!: (value: string) => void;
  const claimed = new Promise<void>(resolve => { markClaimed = resolve; });
  const release = new Promise<string>(resolve => { finish = resolve; });
  const old = read("page", () => { markClaimed(); return release; });
  await claimed;
  await invalidateCorpusTags(dir, ["key:" + corpusKey(["page"], true)]);
  assert.equal(await read("page", async () => "new"), "new");
  finish("old");
  await old;
  const unexpected = async () => assert.fail("unexpected rebuild");
  assert.equal(await read("page", unexpected), "new");
  assert.equal(await read("sibling", unexpected), "untouched");
});

test("introduction and hadith edits preserve Quran scripts, while an ayah edit refreshes them", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-dependencies-"));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const read = (kind: string, value: string) =>
    cacheCorpus(dir, [kind], async () => value, undefined, data => readerBodyTags(data, [kind]));
  const scripts = ["edition-text", "script-surah"];
  assert.equal(isBodyRevision("heading", "toc.revise"), true);
  assert.equal(isBodyRevision("heading", "toc.passageRange"), false);
  for (const kind of scripts) await read(kind, "warm");
  for (const kind of ["heading", "item"]) {
    const tags = contentEditTags(bodyEditTags(kind, "7"));
    await invalidateCorpusTags(dir, tags);
    for (const script of scripts) assert.equal(await read(script, "unexpected"), "warm");
  }
  const ayah = contentEditTags(bodyEditTags("ayah", "8"));
  await invalidateCorpusTags(dir, ayah);
  for (const kind of scripts) assert.equal(await read(kind, "revised"), "revised");
  assert.ok(readerResponseTags("/reader/quran/text/warsh/0", {}).some(tag => ayah.includes(tag)));
  const headings = await bodyIndexScope("heading", "7");
  assert.deepEqual(Object.values(headings).flat(), ["7"]);
});

test("a translation on a readable commentary keeps unrelated pages and navigation warm", async t => {
  const dir = await mkdtemp(join(tmpdir(), "sharh-navigation-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const kind of ["sharh", "headingSharh"]) {
    const read = (id: string, text: string) => cacheCorpus(dir, [kind, id], async () => ({
      kind: kind === "sharh" ? "hadith" : "heading", choices: [],
      items: [{ id, parentBook: "bukhari", text: "شرح", text_en: text }],
    }), undefined, readerBodyTags);
    const sequence = (version: string) => cacheCorpus(dir, ["sequence", kind], async () => version,
      undefined, data => readerBodyTags(data, ["sharh-sequence"]));
    await read("1", "old");
    await read("2", "warm");
    await sequence("warm");
    const source = bodyEditTags(kind, "1");
    const tags = contentEditTags(source, { stableNavigation: true });
    assert.ok(tags.includes("reader:content-edit"));
    await invalidateCorpusTags(dir, tags);
    assert.equal((await read("1", "new")).items[0].text_en, "new");
    assert.equal((await read("2", "unexpected")).items[0].text_en, "warm");
    assert.equal(await sequence("unexpected"), "warm");
    await invalidateCorpusTags(dir, contentEditTags(source));
    assert.equal(await sequence("changed"), "changed");
    assert.equal((await read("2", "changed")).items[0].text_en, "changed");
  }
});

test("translating an existing introduction preserves other books' introduction boundaries", () => {
  const source = bodyEditTags("heading", "77");
  const tags = contentEditTags(source, {stableNavigation: true});
  const affected = (data: unknown) => readerBodyTags(data).some(tag => tags.includes(tag));
  assert(affected({introduction: {id: 77, intro: "مقدمة"}}));
  assert(affected({items: [{id: 77, intro_en: "Preface"}], articleTitles: []}));
  assert(!affected({introduction: {id: 78, intro: "مقدمة"}, introductions: []}));
  assert(!affected({kind: "hadith", navigation: {prev: null}}));
  assert(contentEditTags(source).includes("reader:introductions"));
});

test("Shuab revision keeps Riyad cached while blank introductions retain boundary eviction", async t => {
  const dir = await mkdtemp(join(tmpdir(), "intro-revision-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const tags = (record: Record<string, unknown>) => contentEditTags(bodyEditTags("heading", "169916"), {
    stableNavigation: readableBody("heading", record),
  });
  const read = (id: number, intro: string) => cacheCorpus(dir, ["intro", id], async () => ({
    chapter: { id, intro }, heading: { id }, previous: null, next: "next",
  }), undefined, readerBodyTags);
  await read(169916, "old");
  await read(115350, "warm");
  await invalidateCorpusTags(dir, tags({ intro: "مقدمة", intro_en: null }));
  assert.equal((await read(169916, "revised")).chapter.intro, "revised");
  assert.equal((await read(115350, "unexpected")).chapter.intro, "warm");
  assert(!tags({ intro_en: "Preface" }).includes("reader:introductions"));
  await invalidateCorpusTags(dir, tags({ intro: "  ", intro_en: null }));
  assert.equal((await read(115350, "changed")).chapter.intro, "changed");
});

test("bulk translations and introduction text refresh only their reader dependencies", () => {
  const scope = { ...emptyEditScope(), record: ["7"], virtual: ["8"], intro: ["9"] };
  assert.equal(batchBodyTags(scope), undefined);
  const batch = { ...scope, bodyBatch: true };
  assert.equal(batchBodyTags({ ...batch, books: ["1"] }), undefined);
  const tags = contentEditTags(batchBodyTags(batch)!);
  assert.deepEqual(tags, ["item:7", "virtual:8", "heading:9", "reader:content-edit", "reader:introductions"]);
  assert(!readerBodyTags({ items: [{id: 10, body: "unrelated"}] }).some(tag => tags.includes(tag)));
});

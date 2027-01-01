import { canonicalTest, data } from "./canonicalFixture.js";
import assert from "node:assert/strict";
import test from "node:test";
import { HttpError, pool } from "../server/db.js";
import { queryRequest } from "../server/slowQuery.js";
import { reader } from "../server/features/reader/reader.js";
import { indexCoordinates } from "../server/features/library/canonicalHadithLocation.js";
import { canonicalCode, canonicalHeadingPath, canonicalTocResource } from "../shared/hadith-toc/paths.js";
import { bookRedirectHref, readerAlias } from "../client/src/shared/book-redirect.js";

const page = { offset: 0, size: 25 };
const read = (...parts: string[]) => queryRequest.run({url:null, freshReader:true}, () => reader(parts, page));
const missing = (e: unknown) => e instanceof HttpError && e.status === 404;

canonicalTest("numeric canonical routes resolve only the selected collection's populated paths", async t => {
  const coordinates = indexCoordinates();
  const virtual = new Set(["index", "mishkat", "ahmad-topical", "bulugh", "riyad", "adhkar", "hisn",
    "nawawi40", "ibnrajab50", "lulu-marjan", "mujtaba", "yawm-laylah", "fadail"]);
  const books = [...Object.keys(data.sources), "index", "ahmad", "history"];
  const native: unknown[][] = [];
  t.mock.method(pool, "execute", async (sql: string, args: string[]) => {
    if (sql.includes("FROM books b WHERE")) {
      const alias = args[0];
      if (alias === "ahmad-zuhd") return [[]];
      return [[{alias, id:books.indexOf(alias), type:alias === "history" ? "sirah" : "hadith", virtual:Number(virtual.has(alias))}]];
    }
    if (sql.includes("COUNT(*) count")) {
      const alias = books[Number(args[0])] ?? "index";
      const ids = alias === "index" ? ["straightening-rows"] : Object.keys(data.sources[alias]);
      return [ids.map(topic => ({topic, count:1}))];
    }
    if (sql.includes("FROM toc t WHERE")) {
      assert.doesNotMatch(sql, /t\.h4=\?/);
      native.push(args);
      return [[]];
    }
    throw Error(sql);
  });

  for (const [alias, groups] of Object.entries(data.sources)) {
    if (alias === "ahmad-zuhd") continue;
    const topic = Object.keys(groups).sort((a,b) => coordinates.get(b)!.length - coordinates.get(a)!.length)[0];
    const numbers = coordinates.get(topic)!.map(String);
    const target = {canonicalHref: "/" + alias + "/canonical/" + topic};
    assert.deepEqual(await read(alias, "canonical", ...numbers), target, alias);
    if (numbers.length === 4) assert.deepEqual(await read(alias, ...numbers), target, alias);
  }
  const numbers = coordinates.get("straightening-rows")!.map(String);
  for (const alias of ["index", "bukhari", "mishkat"]) {
    for (const [n, topic] of ["prayer", "worship", "lead", "straightening-rows"].entries()) {
      const parts = numbers.slice(0, n+1);
      const target = {canonicalHref: "/" + alias + "/canonical/" + topic};
      assert.deepEqual(await read(alias, "canonical", ...parts), target);
      if (alias === "index" || parts.length === 4) assert.deepEqual(await read(alias, ...parts), target);
    }
  }
  for (const alias of ["shamail", "ahmad", "history", "ahmad-zuhd"])
    await assert.rejects(read(alias, ...numbers), missing);
  for (const parts of [["0"], ["11.1"], ["11","1","5","999"], [...numbers,"1"], ["11","x"]])
    await assert.rejects(read("index", ...parts), missing);
  assert.equal(native.length, 0);
  for (const alias of ["bukhari", "mishkat"]) {
    for (const depth of [1,2,3]) await assert.rejects(read(alias, ...numbers.slice(0,depth)), missing);
  }
  assert.deepEqual(native.map(args => args.slice(1)), [1,2,3,1,2,3].map(n => [...numbers.slice(0,n),n]));
});

test("canonical redirects keep reader settings, pagination and anchors", () => {
  const target = "/bukhari/canonical/straightening-rows";
  assert.equal(bookRedirectHref(target, new URLSearchParams("lang=ar&o=25"), "#42"), target + "?lang=ar&o=25#42");
});

test("copied canonical links retain query options and have no empty trailing segment", () => {
  for (const path of ["/index/11", "/bukhari/11/1/5/1", "/ahmad-topical/canonical/11/1/5/1",
    "/mishkat/canonical/straightening-rows"]) {
    for (const suffix of ["/", "%20", "%20%20/"]) {
      assert.deepEqual(readerAlias(path + suffix, "?o=25&lang=ar"), {path:path + "?o=25&lang=ar", status:301});
    }
    assert.equal(readerAlias(path, ""), undefined);
  }
  assert.equal(canonicalCode(["11.00","1","5","1"]), "11.1.5.1");
  for (const path of ["/index/11//5/1", "/index/11.1/5/1", "/index/11/1/5/1/2",
    "/bukhari/11/1/5/0", "/sharh/1/2/3/4", "/quran/1/2/3/4", "//index/11/1/5/1"])
    assert.equal(canonicalHeadingPath(path), false, path);
});

canonicalTest("canonical cache revision covers topic pages, numeric links and reader outlines", async () => {
  for (const [id, parts] of indexCoordinates()) {
    const numbers = parts.join("/");
    for (const path of ["/index/" + numbers, "/bukhari/canonical/" + numbers, "/mishkat/canonical/" + id])
      assert.ok(canonicalTocResource("/pages" + path + "?o=25"), path);
    assert.equal(canonicalTocResource("/pages/bukhari/" + numbers), parts.length === 4);
  }
  for (const path of ["/hadith-toc", "/pages/index", "/books/mishkat/canonical-toc/outline",
    "/books/ahmad-topical/canonical-toc/reader-outline/11", "/reader/hadith/index/outline/children"])
    assert.ok(canonicalTocResource(path), path);
  for (const path of ["/pages/quran/2/3", "/pages/bukhari/11/1/5", "/reader/hadith/bukhari/outline/11"])
    assert.equal(canonicalTocResource(path), false, path);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { RowDataPacket } from "mysql2";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { settings } = await import("../server/db.js");
const { toIndexDocument } = await import("../server/features/search/indexDocument.js");
const { indexedArticleCards } = await import("../server/features/community/indexedArticleCards.js");

test("public article cards use the same published rendering and preserve live feed membership", async t => {
  const original = settings.search.meilisearch;
  settings.search.meilisearch = {...original, host:"http://fixture.invalid", writeKey:"fixture", searchKey:"fixture"};
  t.after(() => { settings.search.meilisearch = original; });
  const row = {sourceId:"42", postKind:"article", corpus:"community", book:"community", category:"Fiqh",
    url:"/community/@author/42", original:"A **published** article", markdown:"Private draft",
    title:"Public title", subtitle:"", public_tags:"#Fiqh, PRAYER, fiqh", wallStamp:"current",
    handle:"author", name:"An Author", published_at:new Date("2026-01-01T12:34:56.123Z")};
  const doc = toIndexDocument("article", row);
  assert.deepEqual(doc.wallTags, ["fiqh", "prayer"]);
  assert.equal(doc.wallPublished, row.published_at.getTime());
  assert.match(JSON.parse(doc.wallCard!).feedHtml, /<strong>published<\/strong>/);
  assert.doesNotMatch(doc.wallCard!, /Private draft/);
  assert.equal(toIndexDocument("article", {...row, postKind:"note"}).wallCard, undefined);

  const other = toIndexDocument("article", {...row, sourceId:"43"});
  let hits = [other, doc];
  let unavailable = false;
  let lastBody: Record<string, unknown> = {};
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (unavailable) throw Error("search offline");
    const request = new Request(input, init);
    lastBody = await request.json();
    return Response.json(request.url.endsWith("/search") ? {hits} : {results:hits});
  });
  const members = ["42","43"].map(source_id => ({source_id, wallStamp:"current"})) as RowDataPacket[];
  const filters = {category:"Fiqh", tag:"fiqh,prayer"};
  assert.deepEqual((await indexedArticleCards(members, filters, 0))?.map(card=>card.id), ["42","43"]);
  assert.deepEqual(lastBody.filter, ["corpus = community","postKind = article",'category = "Fiqh"',
    ['wallTags = "fiqh"', 'wallTags = "prayer"']]);
  hits = [doc];
  assert.equal(await indexedArticleCards(members, filters, 0), undefined);
  hits = [{...doc, wallStamp:"old"}, other];
  assert.equal(await indexedArticleCards(members, filters, 0), undefined);
  hits = [other, doc];
  assert.deepEqual((await indexedArticleCards([members[1]], filters, 20, "cursor"))?.map(card=>card.id), ["43"]);
  assert.deepEqual(lastBody.ids, ["article_43"]);
  assert.deepEqual(await indexedArticleCards([], filters, 0), []);
  unavailable = true;
  assert.equal(await indexedArticleCards(members, filters, 0), undefined);
});

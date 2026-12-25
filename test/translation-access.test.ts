import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { queryRequest } from "../server/slowQuery.js";
import LocalAuth from "../server/features/account/services/LocalAuth.js";
import { translationAccess, visibleTranslation } from "../server/features/quran/translationAccess.js";
import { defaultTranslationAlias, khattabAlias } from "../shared/quran-translation.js";

test("translation collections and direct reads require a verified session for Khattab", async t => {
  const previous = process.env.HADITHDB_SESSION_SECRET;
  process.env.HADITHDB_SESSION_SECRET = randomUUID();
  t.after(() => {
    if (previous === undefined) delete process.env.HADITHDB_SESSION_SECRET;
    else process.env.HADITHDB_SESSION_SECRET = previous;
  });
  const app = express();
  app.use((req, _res, next) => queryRequest.run({url:req.path}, next));
  app.use(translationAccess);
  app.use((_req, res) => res.json([defaultTranslationAlias, khattabAlias].filter(visibleTranslation)));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = "http://127.0.0.1:" + address.port;
  const headers = { authorization: "Bearer " + LocalAuth.signUser({uid:"test-reader"}) };
  for (const path of ["/pages/quran/translations/quran:2:255", "/catalog/translation",
    "/reader/quran/settings/translations", "/library/quran", "/search", "/search/filters"]) {
    const [signed, guest] = await Promise.all([fetch(origin + path, {headers}), fetch(origin + path)]);
    assert.deepEqual(await signed.json(), [defaultTranslationAlias, khattabAlias]);
    assert.deepEqual(await guest.json(), [defaultTranslationAlias]);
    assert.match(guest.headers.get("vary") || "", /Authorization/);
  }
  for (const path of ["/pages/quran/en-khattab/quran:2:255", "/pages/quran/EN%2Dkhattab",
    "/books/en-khattab/download.epub", "/books/en-khattab/download.json",
    "/reader/quran/dictionary/word/verses?work=en-khattab"]) {
    assert.equal((await fetch(origin + path)).status, 404);
    assert.equal((await fetch(origin + path, {headers: {authorization:"Bearer hdb1.invalid.invalid"}})).status, 404);
    assert.equal((await fetch(origin + path, {headers})).status, 200);
  }
});

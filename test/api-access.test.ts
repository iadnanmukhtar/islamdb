import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { default: likes } = await import("../server/features/community/api/likesRoutes.js");
const { default: payments } = await import("../server/features/account/api/paymentsRoutes.js");
const { default: translations } = await import("../server/features/reader/api/contentTranslationsRoutes.js");
const { default: community } = await import("../server/features/community/api/communityRoutes.js");
const { default: notebook } = await import("../server/features/notebook/api/notebookRoutes.js");
const { default: items } = await import("../server/features/notebook/api/contentItemsRoutes.js");
const { default: domain } = await import("../server/features/community/services/Community.js");
const { default: config } = await import("../server/features/account/services/PaymentConfig.js");
const { default: auth } = await import("../server/features/account/services/GoogleAuth.js");
const { default: settings } = await import("../server/features/account/services/UserSettings.js");

test("guest reads, personal operations and role-restricted operations retain distinct HTTP responses", async t => {
  const api = express();
  api.use("/likes", likes);
  api.use("/payments", payments);
  api.use("/content-translations", translations);
  api.use("/community", community.api);
  api.use("/notebook", notebook);
  api.use("/content-items", items);
  const server = api.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const request = (method: string, path: string) => fetch("http://127.0.0.1:" + address.port + path, {method});
  t.mock.method(domain, "contributors", async () => []);
  t.mock.method(config, "isEnabled", () => false);
  const translationEnabled = t.mock.method(config, "contentTranslationsEnabled", () => false);
  for (const [method, path, status] of [
    ["GET", "/community/contributors", 200],
    ["HEAD", "/community/contributors", 200],
    ["GET", "/community/posts/example?edit=1", 401],
    ["HEAD", "/community/moderation", 401],
    ["POST", "/community/posts", 401],
    ["POST", "/likes/104869", 401],
    ["GET", "/community/feed?scope=mine", 401],
    ["GET", "/content-items/bookmarks", 401],
    ["PUT", "/content-items/1/bookmark", 401],
    ["GET", "/notebook", 401],
    ["GET", "/payments/summary", 401],
    ["POST", "/payments/checkout", 401],
    ["GET", "/content-translations/estimate", 401],
    ["POST", "/content-translations", 401],
  ] as const) {
    const response = await request(method, path);
    assert.equal(response.status, status, method + " " + path);
    await response.arrayBuffer();
  }
  const verify = t.mock.method(auth, "verifyRequest", async () => { throw Error("Rejected credential"); });
  assert.equal((await request("GET", "/content-items/bookmarks")).status, 401);
  verify.mock.mockImplementation(async () => ({uid: "reader", admin: true, name: "Reader", email: null, photo: null, provider: "local"}));
  t.mock.method(settings, "isAdminUser", async () => false);
  translationEnabled.mock.mockImplementation(() => true);
  t.mock.method(config, "adminOnlyTranslations", () => true);
  assert.equal((await request("GET", "/content-translations/estimate")).status, 403);
});

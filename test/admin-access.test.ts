import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";

process.env.ISLAMDB_MYSQL_URL = "mysql://fixture@127.0.0.1:1/islamdb_test";
const { default: access } = await import("../server/features/account/services/AdminAccess.js");
const { default: settings } = await import("../server/features/account/services/UserSettings.js");
const { pool } = await import("../server/db.js");

test("admin source reads distinguish a busy database, a revoked role and an expired session", async t => {
  t.mock.method(pool, "query", async () => [{}]);
  const profile = { uid: "reader", admin: true };
  const session = t.mock.method(pool, "execute", async () => [[{ profile: JSON.stringify(profile) }]]);
  const busy = Error("Queue limit reached.");
  const membership = t.mock.method(settings, "isAdminUser", async () => { throw busy; });
  const req = { headers: { authorization: "Bearer islamdb1.fixture" } } as Request;
  let status = 200, authorized = 0;
  const res = { status(code: number) { status = code; return this; }, json() {} } as Response;
  const check = () => access.authorize(req, res, () => { authorized++; });

  await assert.rejects(check, error => error === busy);
  membership.mock.mockImplementation(async () => false);
  await check();
  assert.equal(status, 403);
  session.mock.mockImplementation(async () => [[]]);
  await check();
  assert.equal(status, 401);
  assert.equal(authorized, 0);
  session.mock.mockImplementation(async () => [[{ profile: JSON.stringify(profile) }]]);
  membership.mock.mockImplementation(async () => true);
  await check();
  assert.equal(authorized, 1);
  assert.equal(membership.mock.callCount(), 3);
});

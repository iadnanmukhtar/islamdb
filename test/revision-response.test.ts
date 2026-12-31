import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { revisionResponse } from "../server/features/reader/revisionResponse.js";
import { actionResult } from "../client/src/features/admin/action-result.js";

test("long revisions deliver whitespace before completion and one final JSON result", async t => {
  const app = express();
  let finish!: () => void;
  app.post("/:mode", (req, res) => revisionResponse(res, async () => {
    if (req.params.mode !== "fast") await new Promise<void>(resolve => { finish = resolve; });
    return req.params.mode === "success"
      ? { code: 200, cacheTags: ["heading:169916"] }
      : { code: 409, error: "Changed" };
  }, 10));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.close(); server.closeAllConnections(); });
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const post = (mode: string) => fetch("http://127.0.0.1:" + addr.port + "/" + mode,
    { method: "POST", signal: AbortSignal.timeout(3000) });
  assert.equal((await post("fast")).status, 409);
  for (const mode of ["success", "conflict"]) {
    const response = await post(mode);
    assert.equal(response.headers.get("x-accel-buffering"), "no");
    const reader = response.clone().body!.getReader();
    for (let i = 0; i < 2; i++)
      assert.equal(new TextDecoder().decode((await reader.read()).value).trim(), "");
    reader.releaseLock();
    finish();
    assert.deepEqual(await actionResult(response), mode === "success"
      ? { code: 200, cacheTags: ["heading:169916"] }
      : { code: 409, error: "Changed" });
  }
});

test("HTML gateway errors report an unconfirmed write", async () => {
  await assert.rejects(actionResult(new Response("<!DOCTYPE html>", { status: 504 })), /Check the record/);
});

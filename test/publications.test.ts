import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { test } from "node:test";

process.env.ISLAMDB_MYSQL_URL ||= "mysql://test@127.0.0.1/islamdb_test";
const { publicationWorker } = await import("../server/features/seo/publications.js");

async function until(check: () => Promise<boolean>) {
  for (let i = 0; i < 250; i++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail("Timed out waiting for notification worker");
}

test("publication notification retries, coalesces changes and resumes from acknowledgement", async t => {
  const directory = await mkdtemp(join(tmpdir(), "islamdb-feed-"));
  const requests: URLSearchParams[] = [];
  const topic = "https://reader.example/feed.atom";
  const hub = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push(new URLSearchParams(body));
    res.writeHead(requests.length === 1 ? 503 : 204).end();
  });
  await new Promise<void>(resolve => hub.listen(0, "127.0.0.1", resolve));
  const address = hub.address();
  assert.ok(address && typeof address !== "string");
  let snapshot = "first", reads = 0;
  const start = () => publicationWorker(topic, "http://127.0.0.1:" + address.port, directory,
    async () => { reads++; return snapshot; });
  let worker = start();
  t.after(async () => { worker.stop(); hub.close(); await rm(directory, {recursive:true,force:true}); });
  const saved = async () => {
    const file = (await readdir(directory)).find(name => !name.includes("."));
    return !!file && await readFile(join(directory, file), "utf8") === createHash("sha256").update(snapshot).digest("hex");
  };
  await until(saved);
  assert.equal(requests.length, 2);
  worker.stop();
  const before = reads;
  worker = start();
  await until(async () => reads > before);
  snapshot = "second";
  worker.changed();
  worker.changed();
  await until(saved);
  assert.equal(requests.length, 3);
  for (const form of requests) {
    assert.equal(form.get("hub.mode"), "publish");
    assert.equal(form.get("hub.url"), topic);
  }
});

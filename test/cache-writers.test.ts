import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { cacheCorpus } from "../server/http/corpusCache.js";

test("API and reader processes can fill separate keys in the same SQLite cache", async t => {
  const dir = await mkdtemp(join(tmpdir(), "reader-writers-"));
  t.after(() => rm(dir, {recursive:true,force:true}));
  await cacheCorpus(dir, ["initialized"], async () => true);
  const module = new URL("../server/http/corpusCache.ts", import.meta.url).href;
  await Promise.all(["api","reader"].map(async worker => {
    const script = `
      import {cacheCorpus} from ${JSON.stringify(module)};
      const [dir, worker] = process.argv.slice(1);
      let hits = 0;
      for (let pass = 0; pass < 2; pass++) {
        await Promise.all(Array.from({length:240}, (_,i) => cacheCorpus(dir, [worker,i], async () => i,
          result => { if (result === "hit") hits++; })));
      }
      console.log(hits);`;
    const {stdout,stderr} = await promisify(execFile)(process.execPath,
      ["--import","tsx","--input-type=module","-e",script,dir,worker], {timeout:20_000});
    assert.doesNotMatch(stderr, /SQLITE_BUSY/);
    assert.equal(Number(stdout.trim()), 240);
  }));
});

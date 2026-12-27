import assert from "node:assert/strict";
import test from "node:test";
import {readMarkdown, writeMarkdown} from "../client/src/features/notebook/markdown-files.js";

test("local Markdown preserves UTF-8, detects external edits and writes only on save", async () => {
  let bytes = "\uFEFF# صَبْرٌ\r\n\r\nText\r\n";
  const name = "Notes.MD";
  let writes = 0, aborted = false;
  const handle = {
    name,
    getFile: async () => new File([bytes], name),
    createWritable: async () => {
      writes++;
      let pending = "";
      return {
        write: async (value: string) => { pending = value; },
        close: async () => { bytes = pending; },
        abort: async () => { aborted = true; },
      };
    },
  } as unknown as FileSystemFileHandle;
  const doc = await readMarkdown(handle);
  assert.equal(doc.original,bytes);
  assert.equal(writes,0);
  await writeMarkdown(doc,doc.original + "More\r\n");
  assert.equal(bytes,"\uFEFF# صَبْرٌ\r\n\r\nText\r\nMore\r\n");
  assert.equal(writes,1);
  bytes = "Another editor";
  await assert.rejects(writeMarkdown(doc,"stale"), /changed elsewhere/);
  assert.equal(aborted,true);
  assert.equal(bytes,"Another editor");
});

test("local Markdown rejects other extensions, binary and invalid UTF-8 without writing", async () => {
  await assert.rejects(readMarkdown(new File(["# Note"],"other.txt")), /ending in .md/);
  await assert.rejects(readMarkdown(new File(["a\0b"],"binary.md")), /plain Markdown/);
  await assert.rejects(readMarkdown(new File([new Uint8Array([0xff])],"invalid.md")), /UTF-8/);
  const doc = await readMarkdown(new File([],"empty.md"));
  assert.equal(doc.original,"");
  await assert.rejects(writeMarkdown(doc,"test"), /Download copy/);
});

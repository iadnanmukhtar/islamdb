import test from "node:test";
import assert from "node:assert/strict";
import { parseRecitations, recordingFiles } from "../server/features/quran/recitations.js";

const row = (option: string, name: string) => `<div class="blockrwaya"><h3>${name}</h3>
<div class="quran-page"><img src="/ar/cropimage.php?qr=a"><img src="/ar/cropimage.php?qr=b"></div>
<select><option value="${option}">Reader</option></select></div>`;

test("preserves separate script images and maps split Warsh numbering", () => {
  const html = row("1,1,2,255", "حفص عن عاصم") + row("10,2,2,253-254", "ورش عن نافع");
  const entries = parseRecitations(html, 2, 255);
  assert.equal(entries.length, 2);
  assert.equal(entries[1].arabic, "ورش عن نافع");
  assert.deepEqual([entries[1].start, entries[1].end], [253, 254]);
  assert.equal(entries[1].images.length, 2);
  assert.throws(() => parseRecitations(html, 2, 254));
  assert.throws(() => parseRecitations(html, 3, 255));
});

test("queues only the mapped recordings in verse order and rejects missing segments", () => {
  const html = [254, 253, 255].map(n =>
    `<div class="aya" data-sora="2" data-aya="${n}" data-fileexists="1" data-file="${n}="></div>`).join("");
  assert.deepEqual(recordingFiles(html, 2, 253, 254).map(file => new URL(file).searchParams.get("mp3")), ["253=", "254="]);
  assert.throws(() => recordingFiles(html, 2, 252, 254));
  assert.throws(() => recordingFiles(html, 2, 254, 253));
});

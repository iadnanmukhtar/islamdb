import assert from "node:assert/strict";
import test from "node:test";
import { verseScriptBody, verseScriptEnding } from "../shared/verse-script.js";

test("replacing imported verse endings preserves pause signs and interior numbering", () => {
  const words = "عَلَيْهِمْ\u202e٦࣢ۙ غَيْرِ";
  for (const field of ["body", "body_indopak", "body_warsh"]) {
    const clean = verseScriptBody(words + " ۝٧ۚ ۝٧", field);
    assert.equal(clean, words + "ۚ");
    assert.equal(verseScriptBody(clean, field), clean);
    assert.equal(verseScriptEnding(7, field), field === "body_warsh" ? "٧" : "۝٧");
  }
  assert.equal(verseScriptBody(words + " ۝", "body_indopak"), words);
  assert.equal(verseScriptBody(words + " \ue000", "body_indopak"), words);
});

import assert from "node:assert/strict";
import test from "node:test";
import { buildRevisionMessages } from "../server/features/hadith/services/HadithRevision.js";
import { checkRevisionMarkup, revisionRules } from "../skills/islamdb-revise-hadith/references/revision.js";

test("admin Revise includes the skill rules once and preserves title controls", () => {
  const item = { constructor: { name: "RowDataPacket" as const }, body: "قَالَ", title_en: "Existing title" };
  const [system, input] = buildRevisionMessages(item, false, { source: "admin_revise", forceArabicRevision: true });
  assert.equal(system.content, buildRevisionMessages(item, false)[0].content + revisionRules);
  assert.match(system.content, /ALA-LC transliteration first/);
  assert.ok(system.content.includes('***allāhumma'));
  assert.ok(system.content.includes('***\n\n*(O Allah'));
  assert.match(input.content, /arabic_already_revised: no\ntitle_generation_needed: no/);
});

test("mixed emphasis cannot be saved as an admin revision", () => {
  checkRevisionMarkup(["***اللَّهُمَّ***", "***allāhumma***\n\n*(O Allah)*", "**other**\n\n_(meaning)_"]);
  for (const text of ["**_اللَّهُمَّ_**", "text\n\n**_wrong", "wrong_**"])
    assert.throws(() => checkRevisionMarkup(["", text]), /mixed asterisks/);
});

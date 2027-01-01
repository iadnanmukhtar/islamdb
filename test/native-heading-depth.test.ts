import assert from "node:assert/strict";
import test from "node:test";
import editor from "../server/features/library/services/BookTocEditing.js";
import { headingPath } from "../server/features/hadith/hadithNavigation.js";
import { canonicalHeadingPath } from "../shared/hadith-toc/paths.js";

const parent = {id: 1, ordinal: 1, level: 3, h1: 2, h2: 1, h3: 1, h4: null, title_en: "Abu Bakr", title: ""};
const child = {...parent, id: 2, ordinal: 2, level: 4, h4: 1};
const sibling = {...parent, id: 3, ordinal: 3, h3: 2};
const other = {...child, id: 4, ordinal: 4, h3: 2, h4: 5};

test("fourth-level source links stay distinct from numeric canonical links", () => {
  const href = headingPath("suyuti", child);
  assert.equal(href, "/suyuti/original/2/1/1/1");
  assert.equal(canonicalHeadingPath(href), false);
  assert.equal(canonicalHeadingPath("/suyuti/2/1/1/1"), true);
  assert.equal(headingPath("suyuti", parent), "/suyuti/2/1/1");
});

for (const virtual of [0,1]) {
  test("topics belong only to their own subsection in " + (virtual ? "virtual" : "physical") + " books", () => {
    const state = {
      book: {virtual}, headings: [parent,child,sibling,other], revision: "",
      items: [{...parent, tocId: 1, num: "1", num0: 1, numInChapter: 1}],
    } as unknown as Parameters<typeof editor.plan>[0];
    const result = editor.plan(state, {action: "add", level: 4, parentId: 1, title_en: "Second"});
    assert.equal(result.headings[2].h4, 2);
    assert.equal(result.headings[2].h3, 1);
    assert.ok(editor.contains(parent,child));
    assert.ok(!editor.contains(parent,other));
    assert.ok(!editor.contains(child,parent));
    assert.throws(() => editor.plan(state, {action:"delete", id:1}));
    const assigned = editor.plan(state, {action:"assign", id:1, headingId:2});
    assert.equal(assigned.items[0].h4, 1);
    assert.equal(assigned.items[0].tocId, 2);
  });
}

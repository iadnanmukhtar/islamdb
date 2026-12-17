import assert from "node:assert/strict";
import test from "node:test";
import frontmatter from "../server/features/notebook/services/NotebookFrontmatter.js";

test("blank YAML titles preserve a populated note title", () => {
  for (const yaml of ["title:", "title: null", 'title: "  "']) {
    const { attributes } = frontmatter.parse(`---\n${yaml}\n---\nBody`);
    assert.equal(frontmatter.resolveTitle(attributes, "Title", undefined), "Title");
    assert.equal(frontmatter.resolveTitle(attributes, undefined, "Saved"), "Saved");
    assert.notEqual(frontmatter.resolveTitle(attributes, "", "Saved"), "Saved");
  }
});

test("explicit YAML titles and invalid field types still reach validation", () => {
  for (const title of ["New", 42, ["bad"]])
    assert.equal(frontmatter.resolveTitle({title}, "Old", "Old"), title);
  assert.equal(frontmatter.resolveTitle({}, "Old", undefined), "Old");
});

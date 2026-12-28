import assert from "node:assert/strict";
import test from "node:test";
import MarkdownIt from "markdown-it";
import formatting from "../shared/markdown-formatting.js";
import { installTagLinks, notebookTags } from "../shared/notebook-tags.js";

test("numbered references stay out of inline tags while explicit numeric tags survive", () => {
  const parser = new MarkdownIt();
  const body = "- **Opinion #1**\n- **Opinion #2**\n- Idea #1: test\n- Idea #٢: test";
  const saved = ["lecture", "jinn", "aqidah"];
  assert.deepEqual(notebookTags(body, parser, saved), saved);
  assert.deepEqual(notebookTags(body + "\n#2nd #درس٢ #jinn", parser, ["1"]), ["2nd", "درس٢", "jinn", "1"]);
});

test("heading IDs and link labels stay separate from private hashtag links", () => {
  const parser = new MarkdownIt().use(formatting).use(installTagLinks);
  const body = "## Reading {#reading}\n\n[#other](#reading) [Return](#reading) `#code` \\#escaped #1 #درس";
  assert.deepEqual(notebookTags(body, parser), ["درس"]);
  assert.deepEqual(notebookTags(body + " #reading", parser), ["درس", "reading"]);
  const html = parser.render(body, {tagLinks:true});
  assert.equal(html.match(/data-notebook-tag=/g)?.length, 1);
  assert.match(html, /data-notebook-tag="درس"/);
  assert.match(html, /href="#reading">#other<\/a>/);
  assert.doesNotMatch(parser.render(body), /data-notebook-tag/);
});

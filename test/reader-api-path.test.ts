import assert from "node:assert/strict";
import { test } from "node:test";
import { publicReaderJson, readerApiKey } from "../client/src/shared/api-path.js";

test("anonymous media URLs change only in display fields and only once", async () => {
  const image = "/community/media/" + "a".repeat(32);
  const photo = "/community/profile-photo/reader/" + "b".repeat(64);
  const post = {
    author: { photo }, coverUrl: image, social: { cover: "/api/v1" + image },
    mediaHtml: '<img src="' + image + '"><img src="/api/v1' + image + '">',
    html: '<p>src="' + image + '"</p>', markdown: "![](" + image + ")",
  };
  const data = await publicReaderJson(Response.json({items: [post]}), "/community/feed?kind=all");
  assert.deepEqual(data.items[0], {
    ...post, author: {photo: "/api/v1" + photo}, coverUrl: "/api/v1" + image,
    mediaHtml: ('<img src="/api/v1' + image + '">').repeat(2),
  });
  assert.deepEqual(await publicReaderJson(Response.json(post), "/community/posts/1/edit"), post);
});

test("reader outlines load with the same cache key before and after hydration", async () => {
  const outlineBase = "/books/shuab/canonical-toc/reader-outline";
  const page = await publicReaderJson(Response.json({outlineBase}), "/pages/shuab/canonical/call");
  assert.equal(page.outlineBase, "/api/v1" + outlineBase);
  assert.equal(readerApiKey(page.outlineBase), readerApiKey(outlineBase));
});

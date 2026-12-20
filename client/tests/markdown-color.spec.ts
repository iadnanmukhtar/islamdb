import { expect, test } from "@playwright/test";
import sanitize from "sanitize-html";
import { textColorStyles } from "../../shared/markdown-color";
import { plainMarkdownLine } from "../src/features/markdown-editor/markdown-tokens";

test("restricted readers keep only named and RGB foreground colors", () => {
  const markup = '<span style="color:teal;position:absolute">A</span><span style="color:#abc">B</span>' +
    '<span style="color:inherit">C</span><span style="color:#abcd">D</span>';
  expect(sanitize(markup, {allowedAttributes: {span: ["style"]}, allowedStyles: textColorStyles}))
    .toBe('<span style="color:teal">A</span><span style="color:#abc">B</span><span>C</span><span>D</span>');
  expect(plainMarkdownLine("{**Key**}{blue} {الصبر}{#ff0000} {x}{unknown}")).toBe("Key الصبر {x}{unknown}");
});

test("the live editor keeps nested formatting in the author's color", async ({page}) => {
  await page.addInitScript(() => sessionStorage.setItem("sunnah-seen", "1"));
  await page.addInitScript(() => sessionStorage.setItem("islamdb-session", JSON.stringify({uid:"writer", token:"fixture"})));
  await page.route("**/api/v1/community/posts**", route =>
    route.fulfill({json: {post: {id: 88, version: 1, status: "draft"}}}));
  await page.goto("/community/write?kind=article");
  const editor = page.locator(".publishing-markdown .cm-content[aria-label=Article]");
  await editor.fill("{**Key**}{blue} {الصبر}{#ff0000} {*speech*}{purple} {[link](https://example.org)}{teal}\n\nEnd");
  await editor.press("ControlOrMeta+End");
  await expect(editor.locator("strong")).toHaveCSS("color", "rgb(0, 0, 255)");
  await expect(editor.locator(".notebook-arabic")).toHaveCSS("color", "rgb(255, 0, 0)");
  await expect(editor.locator("em")).toHaveCSS("color", "rgb(128, 0, 128)");
  await expect(editor.locator("a")).toHaveCSS("color", "rgb(0, 128, 128)");
});

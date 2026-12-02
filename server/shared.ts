import { createRequire } from "node:module";
import { settings } from "#settings";
import { resolve } from "node:path";

// Keep the shared Community model from advertising remote handles or queuing deliveries.
process.env.ACTIVITYPUB_ENABLED = "0";

// The migration reuses the sibling's authentication, FSRS and notebook logic.
// Resolve its own installed dependencies without booting its Express application.
export const shared = createRequire(
  resolve(settings.sharedRoot, "package.json"),
);

export function publicArticle(markdown: string) {
  const body = shared("./lib/NotebookFrontmatter").exportFields(markdown).body;
  const html = shared("./lib/UserNotebook").render(body, {
    includeHidden: false,
  });
  const $ = shared("cheerio").load(html, null, false);
  $(
    "[data-notebook-reference],.notebook-expand-reference,script,style",
  ).remove();
  $("[data-notebook-wiki]").each((_: number, el: unknown) =>
    $(el).replaceWith($(el).contents()),
  );
  $("a,img").each((_: number, el: unknown) => {
    const node = $(el),
      url = node.attr("href") || node.attr("src") || "";
    if (
      /drive\.google\.com|docs\.google\.com|(?:^|\/)notebook(?:[/?#]|$)|[?&]note_source=/i.test(
        url,
      )
    ) {
      node.replaceWith(node.contents());
    }
  });
  const publicHtml = $.html();
  $("p,div,li,h1,h2,h3,h4,h5,h6,br").append(" ");
  return { html: publicHtml, text: $.text().replace(/\s+/g, " ").trim() };
}

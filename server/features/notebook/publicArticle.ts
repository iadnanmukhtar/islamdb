import notebookFrontmatter from "./services/NotebookFrontmatter.js";
import userNotebook from "./services/UserNotebook.js";
import * as cheerioModule from "cheerio";
export function publicNotebookMarkup(markdown: string) {
  const $ = cheerioModule.load(userNotebook.render(markdown, { includeHidden: false }), null, false);
  $("[data-notebook-reference],.notebook-expand-reference").remove();
  $("[data-notebook-wiki]").each((_, el) => { $(el).replaceWith($(el).contents()); });
  return $;
}

export function publicArticle(markdown: string) {
  const $ = publicNotebookMarkup(notebookFrontmatter.exportFields(markdown).body);
  $("script,style").remove();
  $("a,img").each((_, el) => {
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

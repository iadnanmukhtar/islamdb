import markdownIt from "markdown-it";
import notebookFormatting from "../notebook/services/NotebookFormatting.js";
import markdownHidden from "../../../shared/markdown-hidden.js";
import * as cheerioModule from "cheerio";
import tafsir from "../quran/services/Tafsir.js";

const markdown = new (markdownIt)({ html: true });
markdown.use(notebookFormatting);
markdown.use(markdownHidden);
const { load } = cheerioModule;

export { normalize } from "../../../shared/search-query.js";

export function searchText(source: string): string {
  const text: string = tafsir.stripPageMarkers(source)
    // Commentary imports also use escaped double brackets around inline notes.
    .replace(/(?:\\?\[){2}([\s\S]*?)(?:\\?\]){2}/g, "$1")
    .replace(/\[\^[^\]]+\]:?/g, " ");
  if (/^[\p{L}\p{M}\p{N} ,،؛؟!?۔'’“”]+$/u.test(text)) return text.trim().replace(/ +/g, " ");
  const $ = load(markdown.render(text), null, false);
  $("script,style,template").remove();
  $("img").each((_, el) => {
    $(el).replaceWith(markdown.utils.escapeHtml($(el).attr("alt") || ""));
  });
  $("br,p,div,li,th,td,blockquote,pre,h1,h2,h3,h4,h5,h6").append(" ");
  return $.text().replace(/\s+/gu, " ").trim();
}

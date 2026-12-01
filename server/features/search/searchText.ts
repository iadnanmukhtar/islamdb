import { shared } from "../../shared.js";

const markdown = new (shared("markdown-it"))({ html: true });
markdown.use(shared("./lib/NotebookFormatting"));
markdown.use(shared("./lib/MarkdownHidden"));
const { load } = shared("cheerio");

export function searchText(source: string): string {
  const text: string = shared("./lib/Tafsir").stripPageMarkers(source)
    // Commentary imports also use escaped double brackets around inline notes.
    .replace(/(?:\\?\[){2}([\s\S]*?)(?:\\?\]){2}/g, "$1")
    .replace(/\[\^[^\]]+\]:?/g, " ");
  if (/^[\p{L}\p{M}\p{N} ,،؛؟!?۔'’“”]+$/u.test(text)) return text.trim().replace(/ +/g, " ");
  const $ = load(markdown.render(text), null, false);
  $("script,style,template").remove();
  $("img").each((_: number, el: unknown) => {
    $(el).replaceWith(markdown.utils.escapeHtml($(el).attr("alt") || ""));
  });
  $("br,p,div,li,th,td,blockquote,pre,h1,h2,h3,h4,h5,h6").append(" ");
  return $.text().replace(/\s+/gu, " ").trim();
}

import { Parser } from "htmlparser2";
import { lowercaseArticle } from "./article-prefix";

// Patch text spans only. Serializing the document again would rewrite hydration markers.
export function readerArticleCase(html: string) {
  if (!html.includes("Al-")) return html;
  let result = "", offset = 0, skip = 0;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (skip || ["script", "style", "textarea", "code", "pre"].includes(name) ||
          (attrs.contenteditable != null && attrs.contenteditable !== "false")) skip++;
    },
    onclosetag() { if (skip) skip--; },
    ontext(text) {
      if (skip || !text.includes("Al-")) return;
      result += html.slice(offset, parser.startIndex) + lowercaseArticle(text);
      offset = parser.endIndex + 1;
    },
  }, { decodeEntities: false });
  parser.end(html);
  return result + html.slice(offset);
}

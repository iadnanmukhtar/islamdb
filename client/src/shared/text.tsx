import { markedColor } from "./marked-color";
import { textColorStyles } from "../../../shared/markdown-color";
import { readerHref } from "./reader-link";
import { communityMediaUrl } from "./api-path";
import { hasInlineArabic, inlineArabicHtml } from "../../../shared/markdown-inline-arabic";
import { mediaId } from "../../../shared/notebook-media";
import { renderAyahMarkers } from "../../../shared/ayah-markers";
import { Show } from "solid-js";
import MarkdownIt from "markdown-it";
import { Marked, Renderer } from "marked";
import sanitize from "sanitize-html";
// Older saved previews include quoted headings and their generated TOC links.
function normalizeCachedQuoteHeadings(value: string) {
  if (!value.includes("<blockquote") || !/<h[1-6]\b/i.test(value) || typeof document === "undefined") return value;
  const template = document.createElement("template");
  template.innerHTML = value;
  const headings = template.content.querySelectorAll("blockquote :is(h1,h2,h3,h4,h5,h6)");
  if (!headings.length) return value;
  const removed = new Set<string>();
  for (const heading of headings) {
    const p = document.createElement("p");
    p.className = "notebook-quote-size-" + heading.tagName[1];
    p.dir = heading.getAttribute("dir") || "auto";
    if (heading.id) removed.add("#" + heading.id);
    p.append(...heading.childNodes);
    heading.replaceWith(p);
  }
  for (const toc of template.content.querySelectorAll(".community-toc")) {
    for (const item of toc.querySelectorAll("li")) {
      const href = item.querySelector(":scope > a")?.getAttribute("href");
      if (href && removed.has(href)) item.replaceWith(...item.querySelectorAll(":scope > ul > li"));
    }
    if (!toc.querySelector("li")) toc.remove();
  }
  return template.innerHTML;
}
export function html(value: string, article = false, privateNote = false, underTitle = false, prefix?: string) {
  if (privateNote) value = normalizeCachedQuoteHeadings(value);
  return sanitize(value, {
    allowedTags: [
      ...sanitize.defaults.allowedTags,
      ...(privateNote ? ["button"] : []),
      ...(article ? ["center", "input", "del"] : []),
      "img",
      "mark",
      "sup",
      "sub",
      "details",
      "summary",
    ],
    ...(!article && {allowedStyles: textColorStyles}),
    ...(article && {
      allowedStyles: {"*": {
        color: [/^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i],
        "background-color": [/^(?:#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,%\s]+\))$/i],
        "text-align": [/^(left|right|center|start|end|justify)$/],
        "font-weight": [/^(normal|bold|[1-9]00)$/], "font-style": [/^(normal|italic)$/],
        "text-decoration": [/^(none|underline|overline|line-through)$/],
        "font-size": [/^(?:\d+(?:\.\d+)?(?:px|pt|em|rem|%)|small|smaller|large|larger)$/],
      }},
      exclusiveFilter: (frame: {tag:string; attribs:Record<string,string>}) =>
        frame.tag === "input" && frame.attribs.type !== "checkbox",
    }),
    transformTags: {
      a: (tagName, attribs) => {
        if (!privateNote && attribs.href) attribs.href = readerHref(attribs.href);
        return {tagName, attribs};
      },
      // Saved previews from the previous renderer wrap Arabic runs in inline code.
      code: (tagName, attribs) => attribs.class === "notebook-arabic"
        ? {tagName: "span", attribs: {class: "markdown-inline-arabic", lang: "ar", dir: "rtl"}}
        : {tagName, attribs},
      ...(prefix && {"*": (tagName: string, attribs: Record<string,string>) => {
        // Locally generated anchors can recur in a feed, a print dialog, or
        // two copies of a report. Preserve external links and authored IDs.
        const scope = (id: string) => id.replace(/^(fn(?:ref)?)-(?:passage|notebook|reflection-[\w-]+?)-(\d+(?::\d+)?)$/, "$1-" + prefix + "-$2")
          .replace(/^(article-[a-f0-9]{10}-\d+)$/, prefix + "-$1");
        if (attribs.id) attribs.id = scope(attribs.id);
        if (attribs.href?.startsWith("#")) attribs.href = "#" + scope(attribs.href.slice(1));
        return {tagName, attribs};
      }}),
      ...(article && {input: sanitize.simpleTransform("input", {disabled:"disabled"})}),
      ...(underTitle && /<h1(?:\s|>)/i.test(value) ? Object.fromEntries(
        [1,2,3,4,5].map(level => ["h"+level, sanitize.simpleTransform("h"+(level+1),{"data-note-heading-level":String(level)})]),
      ) : {}),
      img: (tagName, attribs) => {
        const attrs = {...attribs, loading: "lazy"};
        const id = privateNote && mediaId(attribs.src || "");
        if (id) {
          delete attribs.src;
          return {tagName, attribs: {...attribs, loading: "lazy", "data-note-image": id}};
        }
        return {tagName, attribs: {...attrs, src: communityMediaUrl(attribs.src) || ""}};
      },
    },
    allowedAttributes: {
      ...(!article && {
        span: ["style", {name: "class", values: ["markdown-inline-arabic"]}],
        em: [{ name: "class", values: ["source-prophetic-speech"] }],
        i: [{ name: "class", values: ["source-italic"] }],
      }),
      ...(underTitle && Object.fromEntries(["h2","h3","h4","h5","h6"].map(tag => [tag,["data-note-heading-level"]]))),
      ...(privateNote && {button:["type","aria-label","title","data-notebook-reference"], span:["data-notebook-overline"]}),
      ...(article && {
        input: ["type","disabled","checked"], td: ["colspan","rowspan"], th: ["colspan","rowspan","scope"],
        ol: ["start","reversed","type"], li: ["value"], details: ["open"],
      }),
      aside: article ? ["aria-label"] : [],
      a: article ? [...(privateNote ? ["data-notebook-wiki","data-notebook-tag"] : []),"href", "title", "rel", {name:"target",values:["_blank"]}] : ["href", "title"],
      img: ["src", "alt", "loading", ...(privateNote ? ["data-note-image"] : []), ...(article ? ["width","height"] : [])],
      "*": article ? ["dir", "lang", "class", "id", "style", "title"] : ["dir", "lang"],
    },
  });
}
// Match the emphasis convention used by Community and notebook Markdown.
export const sourceMarkdown = new Marked({
  extensions: [markedColor],
  renderer: {
    codespan({text}) {
      return hasInlineArabic(text) ? inlineArabicHtml(text, escapeHtml) : false;
    },
    text(token) {
      if (("tokens" in token && token.tokens) || !/\p{Script_Extensions=Arabic}/u.test(token.text)) return false;
      return inlineArabicHtml(Renderer.prototype.text.call(this, token), value => value);
    },
    em({ raw, tokens }) {
      const tag = raw.startsWith("_") ? "i" : "em";
      return `<${tag} class="${tag === "i" ? "source-italic" : "source-prophetic-speech"}">${this.parser.parseInline(tokens)}</${tag}>`;
    },
  },
});
export function Markdown(p: { text?: string; arabic?: boolean; preserveLines?: boolean }) {
  return (
    <Show when={p.text}>
      <div
        class={p.arabic ? "arabic prose" : "prose"}
        dir={p.arabic ? "rtl" : "auto"}
        innerHTML={html(sourceMarkdown.parse(p.text!, { async: false, breaks: p.preserveLines }) as string)}
      />
    </Show>
  );
}
export { citationUrl, isCitation } from "../../../shared/notebook-links";
const escapeHtml = new MarkdownIt().utils.escapeHtml;
const arabicRuns = /[\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*/gu;
export function arabicRunsHtml(text: string) {
  return renderAyahMarkers(text, value => escapeHtml(value).replace(arabicRuns, '<span class="notebook-arabic">$&</span>'));
}

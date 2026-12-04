import { sizeQuotedHeadings } from "../../../shared/markdown-quote-headings";
import { renderAyahMarkers } from "../../../shared/ayah-markers";
import { Portal } from "solid-js/web";
import { configureParallelRows } from "./markdown-parallel";
import { configureFootnotes } from "./markdown-footnotes";
import { For, Show, createResource, createEffect, createMemo, createSignal } from "solid-js";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import { Marked } from "marked";
import sanitize from "sanitize-html";
import { load } from "./data";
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
export function html(value: string, article = false, privateNote = false, underTitle = false) {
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
      ...(article && {input: sanitize.simpleTransform("input", {disabled:"disabled"})}),
      ...(underTitle && /<h1(?:\s|>)/i.test(value) ? Object.fromEntries(
        [1,2,3,4,5].map(level => ["h"+level, sanitize.simpleTransform("h"+(level+1),privateNote ? {"data-note-heading-level":String(level)} : {})]),
      ) : {}),
      img: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          src: (attribs.src || "").replace(
            /^\/community\/(media|profile-photo)\//,
            "/api/v1/community/$1/",
          ),
          loading: "lazy",
        },
      }),
    },
    allowedAttributes: {
      ...(!article && {
        em: [{ name: "class", values: ["source-prophetic-speech"] }],
        i: [{ name: "class", values: ["source-italic"] }],
      }),
      ...(privateNote && Object.fromEntries(["h2","h3","h4","h5","h6"].map(tag => [tag,["data-note-heading-level"]]))),
      ...(privateNote && {button:["type","aria-label","title","data-notebook-reference"], span:["data-notebook-overline"]}),
      ...(article && {
        input: ["type","disabled","checked"], td: ["colspan","rowspan"], th: ["colspan","rowspan","scope"],
        ol: ["start","reversed","type"], li: ["value"], details: ["open"],
      }),
      aside: article ? ["aria-label"] : [],
      a: article ? [...(privateNote ? ["data-notebook-wiki"] : []),"href", "title", "rel", {name:"target",values:["_blank"]}] : ["href", "title"],
      img: ["src", "alt", "loading", ...(article ? ["width","height"] : [])],
      "*": article ? ["dir", "lang", "class", "id", "style", "title"] : ["dir", "lang"],
    },
  });
}
// Match the emphasis convention used by Community and notebook Markdown.
export const sourceMarkdown = new Marked({
  renderer: {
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
export function isCitation(ref: string) {
  return /^\/?(?:[\w.-]+:[\w.:-]+|(?:sharh|quran)\/[\w.:/-]+)$/.test(ref);
}
export function citationUrl(ref: string) {
  return "/" + ref.replace(/^\//, "");
}
function Embed(p: { citation: string }) {
  const [data] = createResource(
    () => p.citation,
    async (ref) => {
      try {
        return await load("/pages" + citationUrl(ref));
      } catch {
        return {};
      }
    },
  );
  const item = () => data()?.item || data()?.items?.[0];
  return (
    <blockquote>
      <a href={citationUrl(p.citation)}>{p.citation}</a>
      <Markdown arabic text={item()?.body || item()?.text} />
      <Markdown text={item()?.body_en || item()?.text_en} />
    </blockquote>
  );
}
// Offline notes use the same emphasis markers and Arabic runs as ContentMarkdown.
const noteMarkdown = new MarkdownIt({ html: false, breaks: true }).use(footnote);
noteMarkdown.core.ruler.push("notebook_quoted_headings", state => sizeQuotedHeadings(state.tokens));
configureFootnotes(noteMarkdown);
configureParallelRows(noteMarkdown);
// Keep links and citations in the same Markdown document as their footnote definitions.
noteMarkdown.inline.ruler.before("link", "notebook_wiki", (state, silent) => {
  const match = /^(!?)\[\[([^\]\n]+)\]\]/.exec(state.src.slice(state.pos));
  if (!match) return false;
  if (!silent) {
    const [target, label = target] = match[2].split("|");
    const token = state.push("notebook_wiki", "", 0);
    token.content = label;
    token.meta = { target, embed: !!match[1] && isCitation(target) };
  }
  state.pos += match[0].length;
  return true;
});
noteMarkdown.renderer.rules.notebook_wiki = (tokens,i) => {
  const token = tokens[i], target = String(token.meta?.target);
  const escape = noteMarkdown.utils.escapeHtml;
  if (token.meta?.embed) return '<span class="notebook-citation-slot" title="' + escape(target) + '"></span>';
  const url = isCitation(target) ? citationUrl(target) : "/notebook?title=" + encodeURIComponent(target);
  return '<a href="' + escape(url) + '">' + escape(token.content) + '</a>';
};
noteMarkdown.renderer.rules.em_open = (tokens, index, options, _env, renderer) => {
  tokens[index].attrSet("class", tokens[index].markup === "*" ? "source-prophetic-speech" : "source-italic");
  return renderer.renderToken(tokens,index,options);
};
const arabicRuns = /[\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*/gu;
export function arabicRunsHtml(text: string) {
  return renderAyahMarkers(text, value => noteMarkdown.utils.escapeHtml(value).replace(arabicRuns, '<span class="notebook-arabic">$&</span>'));
}
noteMarkdown.renderer.rules.text = (tokens,index) => arabicRunsHtml(tokens[index].content);
for (const name of ["paragraph_open", "blockquote_open", "heading_open", "list_item_open"]) {
  noteMarkdown.renderer.rules[name] = (tokens,i,options,_env,renderer) => {
    tokens[i].attrSet("dir","auto");
    return renderer.renderToken(tokens,i,options);
  };
}
export function LinkedText(p: { text: string }) {
  const markup = createMemo(() => html(noteMarkdown.render(p.text, {prefix:"notebook-local"}), true, true, true));
  const [slots, setSlots] = createSignal<HTMLElement[]>([]);
  let root!: HTMLDivElement;
  createEffect(() => {
    markup();
    setSlots(Array.from(root.querySelectorAll<HTMLElement>(".notebook-citation-slot")));
  });
  return <>
    <div dir="auto" ref={root} innerHTML={markup()} />
    <For each={slots()}>{slot => <Portal mount={slot}><Embed citation={slot.title} /></Portal>}</For>
  </>;
}

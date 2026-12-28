/// <reference path="../../../../shared/markdown-plugins.d.ts" />
import { namedNotebookFootnotes } from "../../../../shared/notebook-footnote-labels.js";
import { installTagLinks, notebookTags } from "../../../../shared/notebook-tags";
import { parseWikiLink } from "../../../../shared/notebook-links";
import MarkdownIt from "markdown-it";
import { installHistoryVideoPreview } from "../reader/history-video-preview";
import footnote from "markdown-it-footnote";
import hljs from "highlight.js/lib/common";
import configureNotebookFormatting from "../../../../shared/markdown-formatting";
import hiddenBlocks from "../../../../shared/markdown-hidden";
import { sizeQuotedHeadings } from "../../../../shared/markdown-quote-headings";
import { configureFootnotes } from "../../shared/markdown-footnotes";
import { arabicRunsHtml, citationUrl, html, Markdown } from "../../shared/text";
import { load } from "../../shared/data";
import { For, createResource, createEffect, createMemo, createSignal } from "solid-js";
import { Portal } from "solid-js/web";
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
const noteMarkdown = new MarkdownIt({ html: true, breaks: true, highlight(code, lang) {
  return lang && hljs.getLanguage(lang) ? hljs.highlight(code, {language:lang}).value : "";
}}).use(footnote).use(configureNotebookFormatting).use(hiddenBlocks).use(installHistoryVideoPreview);
noteMarkdown.core.ruler.push("notebook_quoted_headings", state => sizeQuotedHeadings(state.tokens));
installTagLinks(noteMarkdown);
configureFootnotes(noteMarkdown);
namedNotebookFootnotes(noteMarkdown);

// Keep links and citations in the same Markdown document as their footnote definitions.
noteMarkdown.inline.ruler.before("link", "notebook_wiki", (state, silent) => {
  const embed = state.src[state.pos] === "!";
  const link = parseWikiLink(state.src.slice(state.pos + Number(embed)));
  if (!link || (embed && !link.citation) || state.linkLevel) return false;
  if (!silent) {
    const token = state.push("notebook_wiki", "", 0);
    token.content = link.label;
    token.meta = { ...link, embed };
  }
  state.pos += link.raw.length + Number(embed);
  return true;
});
noteMarkdown.renderer.rules.notebook_wiki = (tokens,i) => {
  const token = tokens[i], target = String(token.meta?.target);
  const escape = noteMarkdown.utils.escapeHtml;
  if (token.meta?.embed) return '<span class="notebook-citation-slot" title="' + escape(target) + '"></span>';
  const href = escape(String(token.meta?.href));
  if (token.meta?.citation) return '<a href="' + href + '">' + escape(token.content) + '</a>';
  return '<a data-notebook-wiki="' + escape(target) + '" href="' +
    href + '">' + escape(token.content) + '</a>';
};
noteMarkdown.renderer.rules.em_open = (tokens, index, options, _env, renderer) => {
  tokens[index].attrSet("class", tokens[index].markup === "*" ? "source-prophetic-speech" : "source-italic");
  return renderer.renderToken(tokens,index,options);
};
noteMarkdown.renderer.rules.text = (tokens,index) => arabicRunsHtml(tokens[index].content);
for (const name of ["paragraph_open", "blockquote_open", "heading_open", "list_item_open"]) {
  noteMarkdown.renderer.rules[name] = (tokens,i,options,_env,renderer) => {
    tokens[i].attrSet("dir","auto");
    return renderer.renderToken(tokens,i,options);
  };
}
// Source line numbers remain available when CodeMirror unmounts distant headings.
export function sourceOutline(markdown: string) {
  const env = {};
  const tokens = noteMarkdown.parse(markdown, env);
  const rows: {text:string; depth:number; line:number}[] = [];
  let parallel: number | undefined, quoteDepth = 0;
  const fragment = document.createElement("template");
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.type === "notebook_parallel_open") parallel = token.map?.[0];
    if (token.type === "notebook_parallel_close") parallel = undefined;
    if (token.type === "blockquote_open") quoteDepth++;
    if (token.type === "blockquote_close") quoteDepth--;
    if (quoteDepth || token.type !== "heading_open") continue;
    const line = parallel ?? token.map?.[0];
    if (line === undefined) continue;
    const inline = tokens[i + 1];
    fragment.innerHTML = noteMarkdown.renderer.renderInline(inline?.children || [], noteMarkdown.options, env);
    rows.push({text: fragment.content.textContent?.trim() || inline?.content || "", depth:Number(token.tag[1]), line:line + 1});
  }
  return rows;
}

export function noteBodyTags(body: string, saved: string[]) {
  return notebookTags(body, noteMarkdown, saved);
}

export function formattedSymbol(source: string) {
  // Markdown-it decodes entities, escaped punctuation and named emoji in text tokens.
  const tokens = noteMarkdown.parseInline(source, {})[0]?.children || [];
  return tokens.length === 1 && ["emoji", "text"].includes(tokens[0].type) ? tokens[0].content : source;
}

function addContents(root: DocumentFragment) {
  const markers = Array.from(root.querySelectorAll("p")).filter(p => !p.children.length && p.textContent.trim() === "@[toc]");
  if (!markers.length) return;
  const headings = Array.from(root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")).filter(h => !h.closest("blockquote"));
  headings.forEach((h, i) => { if (!h.id) h.id = "notebook-local-heading-" + (i + 1); });
  for (const marker of markers) {
    if (!headings.length) { marker.remove(); continue; }
    const nav = document.createElement("nav");
    nav.className = "community-toc";
    nav.setAttribute("aria-label", "Table of contents");
    const title = document.createElement("strong");
    title.textContent = "Contents";
    const list = document.createElement("ul");
    nav.append(title, list);
    const stack = [{level: 0, list}];
    for (const h of headings) {
      const level = Number(h.dataset.noteHeadingLevel || h.tagName[1]);
      while (stack.length > 1 && stack.at(-1)!.level > level) stack.pop();
      let current = stack.at(-1)!;
      if (level > current.level && current.list.lastElementChild) {
        const nested = document.createElement("ul");
        current.list.lastElementChild.append(nested);
        stack.push(current = {level, list:nested});
      }
      current.level = level;
      const li = document.createElement("li"), link = document.createElement("a");
      link.href = "#" + h.id;
      link.textContent = h.textContent;
      li.append(link);
      current.list.append(li);
    }
    marker.replaceWith(nav);
  }
}

export function renderNoteFragment(source: string, underTitle = false, sharePrefix?: string) {
  const safe = html(noteMarkdown.render(source, {tagLinks: underTitle && !sharePrefix, prefix: sharePrefix || "notebook-local", includeHidden: !sharePrefix, videoPreviews: !sharePrefix}), true, !sharePrefix, underTitle);
  if (typeof document === "undefined" || (!source.includes("@[toc]") && !source.includes("<"))) return safe;
  const template = document.createElement("template");
  template.innerHTML = safe;
  if (source.includes("@[toc]")) addContents(template.content);
  // Raw HTML blocks bypass Markdown text tokens. Apply the same Arabic font there.
  if (source.includes("<")) {
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const runs: Text[] = [];
    while (walker.nextNode()) {
      const n = walker.currentNode as Text;
      if (/\p{Script_Extensions=Arabic}/u.test(n.data) && !n.parentElement?.closest(".notebook-arabic,.markdown-inline-arabic,code,pre")) runs.push(n);
    }
    for (const n of runs) {
      const fragment = document.createElement("template");
      fragment.innerHTML = arabicRunsHtml(n.data);
      n.replaceWith(fragment.content);
    }
  }
  return template.innerHTML;
}

export function LinkedText(p: { text: string }) {
  const markup = createMemo(() => renderNoteFragment(p.text, true));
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

import { citationUrl } from "../../../../shared/notebook-links";
import { inlineTags, tagHref } from "../../../../shared/notebook-tags";
import { readerApiPath } from "../../shared/api-path";
import { hasInlineArabic } from "../../../../shared/markdown-inline-arabic";
import { isNamedFootnote } from "../../../../shared/notebook-footnote-labels.js";
import { createComponent } from "solid-js";
import { render as mountComponent } from "solid-js/web";
import { CommunityImage } from "../community/wall-media";
import { mediaId } from "../../../../shared/notebook-media";
import { attachmentNode } from "../notebook/note-media";
import {
  Facet,
  StateEffect,
  StateField,
  type Range,
  Text,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  GutterMarker,
  lineNumberWidgetMarker,
  WidgetType,
} from "@codemirror/view";
import { marked, type Tokens } from "marked";
import { createNoteParser, safeLink } from "./markdown-tokens";
import { liveFootnoteBodies } from "../../shared/footnote-preview";
import { caretOffset } from "./editor-caret";
import { formattedSymbol, renderNoteFragment } from "../notebook/note-renderer";

const parser = createNoteParser();
parser.use({extensions: [{
  name: "inlineFootnote", level: "inline",
  start: source => source.indexOf("^["),
  tokenizer(source) {
    if (!source.startsWith("^[")) return;
    let depth = 1;
    for (let i = 2; i < source.length; i++) {
      if (source[i] === "\\") i++;
      else if (source[i] === "[") depth++;
      else if (source[i] === "]" && --depth === 0)
        return {type: "inlineFootnote", raw: source.slice(0,i+1), text:source.slice(2,i)};
    }
  }
}]});
type Token = Tokens.Generic;

// Source ranges always refer to the authored document. Decorations never enter it.
const mountedImages = new WeakMap<HTMLElement, () => void>();

export function liveLink(event: Event) {
  return event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a.notebook-live-link") : null;
}

class FormattedToken extends WidgetType {
  ignoreEvent(event: Event) {
    return !liveLink(event);
  }
  destroy(element: HTMLElement) {
    mountedImages.get(element)?.();
    mountedImages.delete(element);
  }
  constructor(
    readonly token: Token,
    readonly source: string,
    readonly block: boolean,
  ) {
    super();
  }
  eq(other: FormattedToken) {
    return (
      this.source === other.source &&
      this.token.type === other.token.type &&
      this.token.depth === other.token.depth &&
      this.token.label === other.token.label &&
      this.token.definition === other.token.definition &&
      this.token.contentsSource === other.token.contentsSource &&
      this.token.contentsTargets?.join() === other.token.contentsTargets?.join() &&
      this.block === other.block
    );
  }
  get hasNumberedRows() {
    return this.block && (this.token.type === "table" ||
      (this.token.type === "paragraph" && /\n[ \t]*:[ \t]+/.test(this.source)));
  }
  toDOM(view: EditorView) {
    const el = document.createElement(this.block ? "div" : "span");
    el.className = "notebook-live-token";
    const token = this.token;
    if (token.type === "image" || (token.type === "link" && mediaId(token.href))) {
      if (token.type === "image" && /^\/community\/media\/[a-f0-9]{32}$/.test(token.href)) {
        mountedImages.set(el, mountComponent(() => createComponent(CommunityImage, {
          src: readerApiPath(token.href), alt: token.text, private: true,
        }), el));
      } else el.append(attachmentNode(token.type === "image", token.text, token.href));
      el.addEventListener("load", () => view.requestMeasure(), true);
    } else if (token.type === "bullet" || token.type === "number") {
      el.classList.add(token.type === "bullet" ? "notebook-live-bullet" : "notebook-live-number");
      el.textContent = token.label ?? ["•", "◦", "▪"][(token.depth ?? 0) % 3];
    } else if (token.type === "def") {
      el.textContent = token.tag + " → " + token.href;
    } else if (token.type === "symbol") {
      el.textContent = token.text;
    } else if (token.type === "footnoteReference" || token.type === "inlineFootnote") {
      const marker = document.createElement("sup");
      marker.textContent = "[" + token.label + "]";
      if (token.type === "footnoteReference") {
        marker.dataset.footnoteRef = token.label;
        marker.tabIndex = 0;
        if (token.definition) liveFootnoteBodies.set(marker, () => {
          const body = document.createElement("div");
          body.innerHTML = renderNoteFragment(token.definition);
          return body;
        });
      }
      el.append(marker);
    } else {
      if (token.type === "contents") {
        const template = document.createElement("template");
        template.innerHTML = renderNoteFragment(token.contentsSource);
        const nav = template.content.querySelector(".community-toc");
        if (nav) {
          nav.querySelectorAll("a").forEach((link, index) => {
            link.onmousedown = event => { event.preventDefault(); event.stopPropagation(); };
            link.onclick = event => {
              event.preventDefault();
              const at = token.contentsTargets[index];
              if (at !== undefined) {
                view.focus();
                view.dispatch({selection:{anchor:at}, effects:EditorView.scrollIntoView(at, {y:"start"})});
              }
            };
          });
          el.append(nav);
        }
      } else if (token.type === "footnoteDefinition") {
        const row = document.createElement("div");
        row.className = "community-edit-footnote";
        row.dataset.footnote = token.label;
        const caption = document.createElement("span");
        caption.className = "community-footnote-label";
        caption.textContent = token.label + ".";
        const body = document.createElement("div");
        body.className = "community-footnote-body";
        body.dir = "auto";
        body.setAttribute("aria-label", "Footnote " + token.label);
        body.innerHTML = renderNoteFragment(token.text);
        row.append(caption, body);
        el.append(row);
      } else {
        const template = document.createElement("template");
        template.innerHTML = renderNoteFragment(this.source);
        const content = !this.block && template.content.firstElementChild?.tagName === "P"
          ? template.content.firstElementChild : template.content;
        el.append(...content.childNodes);
      }
    }
    if (this.hasNumberedRows) {
      const table = el.querySelector("table");
      const rows = table ? Array.from(table.rows) : el.querySelectorAll("dl > dt, dl > dd");
      // The second Markdown line sets column alignment and has no rendered row.
      if (rows.length + Number(!!table) === this.source.split("\n").length) {
        rows.forEach((row, index) => row.setAttribute("data-note-row", String(table && index > 0 ? index + 1 : index)));
        el.classList.add("notebook-numbered-widget");
      }
    }
    if (token.type !== "contents") {
      for (const link of el.querySelectorAll("a[href]")) {
        if (safeLink(link.getAttribute("href"))) link.classList.add("notebook-live-link");
      }
    }
    for (const details of el.querySelectorAll("details")) {
      details.addEventListener("toggle", () => view.requestMeasure());
      const summary = details.querySelector(":scope > summary");
      // Keep the rendered widget mounted while the browser toggles the disclosure.
      summary?.addEventListener("mousedown", event => {
        event.preventDefault();
        event.stopPropagation();
      });
      summary?.addEventListener("click", event => event.stopPropagation());
    }
    el.addEventListener("mousedown", (event) => {
      if (
        !(event instanceof MouseEvent) ||
        event.button !== 0 ||
        liveLink(event) ||
        event.shiftKey
      )
        return;
      const row = event.target instanceof Element && event.target.closest<HTMLElement>("[data-note-row]");
      const start = view.posAtDOM(el);
      const line = row && view.state.doc.line(view.state.doc.lineAt(start).number + Number(row.dataset.noteRow));
      const offset = line && row ? line.from - start + caretOffset({value:line.text}, row, event)
        : caretOffset({ value: this.source }, el, event);
      event.preventDefault();
      view.focus();
      view.dispatch({
        selection: { anchor: start + Math.min(offset, this.source.length) },
      });
    });
    el.addEventListener("click", (event) => {
      if (!liveLink(event)) event.preventDefault();
    });
    return el;
  }
}

class TaskMarker extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }
  eq(other: TaskMarker) {
    return other.checked === this.checked;
  }
  toDOM() {
    const span = document.createElement("span");
    span.className = "notebook-live-task";
    span.textContent = this.checked ? "☑" : "☐";
    return span;
  }
}
export const expandReference = Facet.define<(from: number, ref: string) => void>();
class ReferenceButton extends WidgetType {
  constructor(readonly ref: string) { super(); }
  eq(other: ReferenceButton) { return this.ref === other.ref; }
  toDOM(view: EditorView) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "notebook-expand-reference";
    button.title = "Expand " + this.ref;
    button.setAttribute("aria-label", button.title);
    const icon = document.createElement("i");
    icon.className = "bi bi-arrows-fullscreen";
    icon.setAttribute("aria-hidden", "true");
    button.append(icon);
    button.onmousedown = e => e.preventDefault();
    button.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      const end = view.posAtDOM(button);
      view.state.facet(expandReference)[0]?.(end - this.ref.length, this.ref);
    };
    return button;
  }
}

type Piece = {
  link?: boolean;
  reference?: string;
  anchorId?: string;
  from: number;
  to: number;
  decorations: Range<Decoration>[];
  active?: Range<Decoration>[];
  revealOnLine?: boolean;
};
export const tagLinks = Facet.define<boolean>();
function parsePieces(doc: Text, tags: boolean, quoteDepth = 0): Piece[] {
  const source = doc.toString();
  const pieces: Piece[] = [];
  // Marked removes one level of indentation when it tokenizes a list item.
  // Map its logical lines back to the original lines before decorating children.
  function visitList(list: Token, row: number, depth: number) {
    let number = Number(list.start);
    const digits = list.ordered ? String(number + list.items.length - 1).length : 1;
    for (const item of list.items as Token[]) {
      const line = doc.line(row);
      const prefix =
        /^([ \t]*)([-*+]|\d+[.)])([ \t]*)(?:\[([ xX])\](?:[ \t]+|$))?/.exec(
          line.text,
        );
      if (!prefix) return;
      // Reserve a marker column at each level, including the outer list.
      // Allow extra room when editing the raw checkbox syntax.
      const end = line.from + prefix[0].length;
      const inset = (extra = 0) => Decoration.line({
        class: "notebook-list-line",
        attributes: {style: `--list-inset:calc(${(depth + 1) * 1.6}em + ${Math.max(0, digits - 2) + extra}ch)`},
      }).range(line.from);
      const label = list.ordered ? `${number++}.` : undefined;
      const widget = prefix[4] !== undefined
        ? new TaskMarker(prefix[4] !== " ")
        : new FormattedToken({type: label ? "number" : "bullet", raw: prefix[2], depth, label}, prefix[0], false);
      pieces.push({
        from: line.from, to: end, revealOnLine: true,
        decorations: [inset(), Decoration.replace({widget}).range(line.from, end)],
        active: [inset(prefix[4] !== undefined ? 3 : 0), Decoration.mark({class:"notebook-list-source"}).range(line.from, end)],
      });
      const logicalLines = item.text.split("\n") as string[];
      const starts = [0];
      for (const logical of logicalLines)
        starts.push(starts[starts.length - 1] + logical.length + 1);
      let cursor = 0,
        lineIndex = 0;
      function locate(part: Token, block: boolean) {
        const offset = item.text.indexOf(part.raw.replace(/\n+$/, ""), cursor);
        if (offset < 0) return;
        while (
          lineIndex + 1 < logicalLines.length &&
          starts[lineIndex + 1] <= offset
        )
          lineIndex++;
        cursor = offset + part.raw.length;
        if (part.type === "list") {
          visitList(part, row + lineIndex, depth + 1);
          return;
        }
        // Marked strips indentation from continuation lines. Map text one
        // line at a time so tags and symbols keep their physical offsets.
        const fragments = part.type === "text" ? part.raw.split("\n") : [part.raw];
        for (const [index, raw] of fragments.entries()) {
          if (!raw || lineIndex + index >= logicalLines.length) continue;
          const physical = doc.line(row + lineIndex + index);
          const pos = physical.to - logicalLines[lineIndex + index].length +
            (index ? 0 : offset - starts[lineIndex]);
          if (pos >= physical.from && source.startsWith(raw.replace(/\n+$/, ""), pos))
            visit(raw === part.raw ? part : {...part, raw}, pos, block);
        }
      }
      for (const child of item.tokens ?? []) {
        if (child.type === "checkbox") continue;
        if (child.type === "text" && child.tokens) {
          for (const part of child.tokens) locate(part, false);
        } else locate(child, true);
      }
      row += item.raw.split("\n").length - 1;
    }
  }
  // Parse the body normally, then map its decorations back to the authored
  // lines. Keeping the newlines in CodeMirror also keeps its native gutter.
  function visitQuote(raw: string, from: number) {
    const first = doc.lineAt(from).number;
    const starts: number[] = [];
    const body = Text.of(raw.split("\n").map((text, index) => {
      const line = doc.line(first + index);
      const prefix = /^ {0,3}>[ \t]?/.exec(text)?.[0] || "";
      const at = index === 0 ? from : line.from;
      starts.push(at + prefix.length);
      const depth = quoteDepth + 1;
      const lineStyle = Decoration.line({
        class: "notebook-live-quote",
        attributes: {style: "--quote-depth:" + depth},
      }).range(line.from);
      const decorations = [lineStyle];
      if (prefix) decorations.push(Decoration.replace({}).range(at, at + prefix.length));
      pieces.push({from: at, to: at + prefix.length, revealOnLine: true,
        decorations, active: [lineStyle]});
      return text.slice(prefix.length);
    }));
    const physical = (pos: number) => {
      const line = body.lineAt(pos);
      return starts[line.number - 1] + pos - line.from;
    };
    const mapRange = (range: Range<Decoration>) => {
      const start = physical(range.from);
      // Line decorations must land before the outer quote prefix.
      if (range.value.spec.class === "notebook-live-quote" || range.value.spec.class === "notebook-list-line")
        return range.value.range(doc.lineAt(start).from);
      return range.value.range(start, physical(range.to));
    };
    for (const piece of parsePieces(body, tags, quoteDepth + 1)) {
      pieces.push({...piece, from: physical(piece.from), to: physical(piece.to),
        decorations: piece.decorations.map(mapRange), active: piece.active?.map(mapRange)});
    }
  }
  function visit(t: Token, from: number, block: boolean, allowTags = tags) {
    const raw = t.raw.replace(/\n+$/, ""),
      to = from + raw.length;
    if (!raw || t.type === "space") return;
    if (t.type === "text" || t.type === "escape") {
      if (allowTags && t.type === "text") {
        for (const match of inlineTags(raw)) {
          const start = from + match.index, end = start + match[0].length;
          const attributes = {"data-notebook-tag":match[1]};
          const mark = Decoration.mark({tagName:"a", class:"notebook-live-link",
            attributes:{...attributes, href:tagHref(match[1]), title:"Click to filter notes"}}).range(start,end);
          const editable = Decoration.mark({class:"notebook-live-link", attributes}).range(start,end);
          pieces.push({from:start, to:end, link:true, decorations:[mark], active:[editable]});
        }
      }
      const matches = t.type === "escape" ? [Object.assign([raw], {index:0})] :
        raw.matchAll(/:[\w+-]+:|&(?:#\d+|#x[\da-f]+|[a-z][a-z0-9]+);/gi);
      for (const match of matches) {
        const text = formattedSymbol(match[0]);
        if (text === match[0]) continue;
        const start = from + match.index, end = start + match[0].length;
        const widget = new FormattedToken({type:"symbol", raw:match[0], text}, match[0], false);
        pieces.push({from:start, to:end, decorations:[Decoration.replace({widget}).range(start,end)]});
      }
      return;
    }
    if (t.type === "blockquote" && !/^\[![a-z][a-z0-9_-]*\]/i.test(t.text) && !/\{\.callout\}/.test(t.text)) {
      visitQuote(raw, from);
      return;
    }
    if (t.type === "list" && t.items) {
      visitList(t, doc.lineAt(from).number, 0);
      return;
    }
    if (
      (t.type === "heading" || t.type === "subtext") &&
      t.tokens &&
      !raw.includes("\n")
    ) {
      const subtext = t.type === "subtext";
      const prefix = subtext
        ? /^-# /.exec(raw)
        : /^ {0,3}#{1,6}(?:[ \t]+|$)/.exec(raw);
      if (prefix) {
        const anchor = !subtext && /\s+\{#([\p{L}_][\p{L}\p{N}_:.-]*)\}\s*$/u.exec(t.text);
        const style = Decoration.mark({
          ...(anchor && {attributes: {id:anchor[1]}}),
          tagName: subtext || quoteDepth ? "span" : "h" + t.depth,
          class: subtext ? "notebook-subtext" : quoteDepth ? "notebook-quote-size-" + t.depth : "notebook-live-heading",
        }).range(from, to);
        const start = from + prefix[0].length;
        const end = subtext ? to : start + (anchor ? anchor.index : t.text.length);
        const decorations = [style, Decoration.replace({}).range(from, start)];
        if (end < to) decorations.push(Decoration.replace({}).range(end, to));
        pieces.push({ from, to, anchorId: anchor ? anchor[1] : undefined, decorations, active: [style] });
        let pos = start;
        for (const child of t.tokens) {
          if (!source.startsWith(child.raw, pos) || pos >= end) break;
          const visible = pos + child.raw.length > end && child.type === "text"
            ? {...child, raw: source.slice(pos, end)} : child;
          visit(visible, pos, false, allowTags);
          pos += child.raw.length;
        }
        return;
      }
    }
    if (
      t.type === "paragraph" && !/\n[ \t]*:[ \t]+/.test(raw) &&
      t.tokens &&
      !t.tokens.some((child) => child.type === "html")
    ) {
      let pos = from;
      for (const child of t.tokens) {
        if (!source.startsWith(child.raw, pos)) break;
        if (child.type === "text") {
          for (const match of child.raw.matchAll(/(?<![\w/:.\\-])(?:quran:(?:\d{1,3}|[a-z][a-z0-9_-]*):\d{1,3}(?:-\d{1,3})?|(?!quran:)[a-z][a-z0-9_-]*:\d+[a-z]?)(?![\w:–-])/gi)) {
            const start = pos + match.index, end = start + match[0].length;
            const icon = Decoration.widget({widget:new ReferenceButton(match[0]),side:1}).range(end);
            const link = Decoration.mark({tagName:"a", class:"notebook-live-link",
              attributes:{href:citationUrl(match[0]), title:"Click to follow link"}}).range(start,end);
            pieces.push({from:start,to:end,reference:match[0],link:true,decorations:[link,icon],active:[icon]});
          }
        }
        visit(child, pos, false);
        pos += child.raw.length;
      }
      return;
    }

    if (!raw.includes("\n") && (t.type === "image" || (t.type === "link" && mediaId(t.href)))) {
      pieces.push({from, to, revealOnLine: false, decorations: [
        Decoration.replace({widget: new FormattedToken(t, raw, false)}).range(from, to)
      ]});
      return;
    }
    const tag = (
      {
        strong: raw.startsWith("__") ? "u" : "strong",
        em: "em",
        highlight: "mark",
        textColor: "span",
        del: "s",
        codespan: hasInlineArabic(t.text || "") ? "span" : "code",
        superscript: "sup",
        subscript: "sub",
        link: "span",
        notebookWiki: "span",
        literalItalic: "em",
      } as Record<string, string>
    )[t.type];
    const wiki = t.type === "notebookWiki";
    const label = wiki ? t.label : t.text;
    const noteLink = wiki && !t.citation;
    const href = wiki ? t.href : t.type === "link" && safeLink(t.href);
    // Locate the content after the opening delimiter, even for [x](x).
    const inset =
      wiki ? raw.indexOf(label, raw.includes("|") ? raw.indexOf("|") + 1 : 2) : t.type === "link" && raw.startsWith("[")
        ? 1
        : tag && label
          ? raw.indexOf(label)
          : -1;
    if (
      tag &&
      label &&
      inset >= 0 &&
      raw.slice(inset, inset + label.length) === label
    ) {
      const start = from + inset,
        end = start + label.length;
      const cls =
        t.type === "em" && raw.startsWith("*")
          ? "source-prophetic-speech"
          : tag === "em"
            ? "source-italic"
            : href
              ? "notebook-live-link"
              : "";
      const colorStyle = t.type === "textColor" ? {attributes: {style: "color:" + t.color}} : {};
      const decorations = [
        Decoration.mark({ ...colorStyle, tagName: href ? "a" : tag, class: cls,
          ...(href && {attributes: {href, title: (t.title ? t.title + " · " : "") + "Click to follow link",
            ...(noteLink && {"data-notebook-wiki": t.target})}}),
        }).range(start, end),
      ];
      if (tag === "u") {
        for (const run of label.matchAll(
          /[\p{Script_Extensions=Arabic}\u200c\u200d ]+|[^\p{Script_Extensions=Arabic}\u200c\u200d ]+/gu,
        )) {
          const cls = /\p{Script_Extensions=Arabic}/u.test(run[0])
            ? "notebook-live-overline"
            : "notebook-underline";
          decorations.push(
            Decoration.mark({ class: cls }).range(
              start + run.index,
              start + run.index + run[0].length,
            ),
          );
        }
      }
      if (from < start)
        decorations.push(Decoration.replace({}).range(from, start));
      if (end < to) decorations.push(Decoration.replace({}).range(end, to));
      pieces.push({
        from,
        to,
        decorations,
        link: !!href,
        active: [
          Decoration.mark({ ...colorStyle, tagName: tag, class: cls }).range(from, to),
          ...decorations.filter(
            (d) =>
              d.value.spec.class === "notebook-live-overline" ||
              d.value.spec.class === "notebook-underline",
          ),
        ],
      });
      if (t.tokens) {
        let pos = start;
        for (const child of t.tokens) {
          if (
            !source.startsWith(child.raw, pos) ||
            pos + child.raw.length > end
          )
            break;
          visit(child, pos, false, allowTags && !href && !wiki && t.type !== "link");
          pos += child.raw.length;
        }
      }
      return;
    }
    const active: Range<Decoration>[] = [];
    if (t.type === "heading" && raw.includes("\n")) {
      const delimiter = doc.lineAt(to);
      active.push(Decoration.mark({tagName:"h" + t.depth, class:"notebook-live-heading"}).range(from,delimiter.from - 1));
    }
    pieces.push({
      from,
      to,
      active,
      decorations: [
        Decoration.replace({
          widget: new FormattedToken(t, raw, block),
          block,
        }).range(from, to),
      ],
    });
  }
  let offset = 0;
  let tokens;
  try {
    tokens = parser.lexer(source);
  } catch {
    tokens = marked.lexer(source);
  }
  const definitions = new Map<string, string>();
  for (const t of tokens as Token[]) {
    if (t.type === "footnoteDefinition") definitions.set(t.label, t.text);
  }
  const labels = new Set<string>();
  let number = 0;
  parser.walkTokens(tokens, token => {
    const t = token as Token;
    if (t.type === "footnoteReference") t.definition = definitions.get(t.label);
    if (t.type === "footnoteReference" && !isNamedFootnote(t.label) && !labels.has(t.label)) {
      labels.add(t.label);
      number++;
    }
    if (t.type === "inlineFootnote") t.label = String(++number);
  });
  if (tokens.some(t => t.raw.trim() === "@[toc]")) {
    const headings: string[] = [], positions: number[] = [];
    let at = 0;
    for (const token of tokens) {
      if (token.type === "heading" || (token.type === "parallel" && /^#{1,6} /.test(token.raw))) {
        headings.push(token.raw.trimEnd());
        positions.push(at);
        if (token.type === "parallel") positions.push(at + token.left.length + 2);
      }
      at += token.raw.length;
    }
    for (const t of tokens as Token[]) if (t.type === "paragraph" && t.raw.trim() === "@[toc]") {
      t.type = "contents";
      t.contentsSource = ["@[toc]", ...headings].join("\n\n");
      t.contentsTargets = positions;
    }
  }
  for (const token of tokens) {
    // Lexer normalization must never apply a decoration at an unrelated offset.
    if (!source.startsWith(token.raw, offset)) break;
    visit(token, offset, true);
    offset += token.raw.length;
  }
  for (const piece of pieces) {
    // Reveal whitespace normally concealed by a heading prefix, link or widget.
    piece.revealOnLine ??= piece.decorations.some(
      (d) =>
        !d.value.spec.tagName &&
        !d.value.spec.class &&
        /\s/u.test(source.slice(d.from, d.to)),
    );
  }
  return pieces;
}

const focus = StateEffect.define<boolean>();
const pieces = StateField.define<Piece[]>({
  create: (state) => parsePieces(state.doc, !!state.facet(tagLinks)[0]),
  update: (old, tr) => (tr.docChanged ? parsePieces(tr.newDoc, !!tr.startState.facet(tagLinks)[0]) : old),
});
export function anchorPosition(state: import("@codemirror/state").EditorState, id: string) {
  return state.field(pieces, false)?.find(piece => piece.anchorId === id)?.from;
}
export function referenceAt(state: import("@codemirror/state").EditorState, from: number) {
  return state.field(pieces, false)?.find(piece => piece.from === from && piece.reference)?.reference;
}
const focused = StateField.define<boolean>({
  create: () => false,
  update: (old, tr) => tr.effects.find((e) => e.is(focus))?.value ?? old,
});
class BlockLineNumber extends GutterMarker {
  constructor(readonly label: string) {
    super();
  }
  eq(other: BlockLineNumber) {
    return this.label === other.label;
  }
  toDOM() {
    return document.createTextNode(this.label);
  }
}

// A rendered table must share column widths across rows. Keep its semantic DOM
// intact and measure the gutter against those rows after wrapping or resizing.
class RowLineNumbers extends GutterMarker {
  constructor(readonly first: number, readonly last: number, readonly table: boolean) { super(); }
  eq(other: RowLineNumbers) {
    return this.first === other.first && this.last === other.last && this.table === other.table;
  }
  toDOM() {
    const group = document.createElement("span");
    group.className = "notebook-row-numbers";
    for (let line = this.first; line <= this.last; line++) {
      if (this.table && line === this.first + 1) continue;
      const label = document.createElement("span");
      label.textContent = label.dataset.noteLine = String(line);
      group.append(label);
    }
    return group;
  }
}

export const liveMarkdown = [
  lineNumberWidgetMarker.of((view, widget, block) => {
    if (!(widget instanceof FormattedToken) || !widget.block) return null;
    const first = view.state.doc.lineAt(block.from).number;
    const last = view.state.doc.lineAt(block.to).number;
    if (widget.hasNumberedRows && (widget.token.type === "table" ||
        widget.source.split("\n").slice(1).every(line => /^[ \t]*:[ \t]+/.test(line))))
      return new RowLineNumbers(first, last, widget.token.type === "table");
    return new BlockLineNumber(
      first === last ? String(first) : first + "–" + last,
    );
  }),
  EditorView.decorations.compute(["doc"], (state) => {
    const ranges: Range<Decoration>[] = [];
    const directions = {
      auto: Decoration.line({ attributes: { dir: "auto" } }),
      rtl: Decoration.line({ attributes: { dir: "rtl" } }),
      ltr: Decoration.line({ attributes: { dir: "ltr" } }),
    };
    // Use the authored text even when CodeMirror hides Markdown delimiters or
    // replaces text with widgets. The browser supplies Unicode bidi direction.
    const probe = document.createElement("bdi");
    probe.dir = "auto";
    const letters = new Map<string, Decoration>();
    const arabic = Decoration.mark({ class: "notebook-arabic" });
    const ayahMarker = Decoration.mark({class:"quran-ayah-end-marker", attributes:{lang:"ar",dir:"rtl"}});
    for (let i = 1; i <= state.doc.lines; i++) {
      const line = state.doc.line(i);
      const content = line.text.replace(/^[\s>]*(?:[-+*]|\d+[.)])\s+\[[ xX]\]\s+/, "");
      const letter = content.match(/\p{Letter}/u)?.[0];
      let direction = directions.auto;
      if (letter) {
        const cached = letters.get(letter);
        if (cached) direction = cached;
        else {
          probe.textContent = letter;
          direction = probe.matches(":dir(rtl)") ? directions.rtl : directions.ltr;
          letters.set(letter, direction);
        }
      }
      ranges.push(direction.range(line.from));
      let offset = line.from;
      for (const part of line.text.split(/(۝[٠-٩۰-۹]+)/u)) {
        if (/^۝[٠-٩۰-۹]+$/u.test(part)) ranges.push(ayahMarker.range(offset,offset + part.length));
        else for (const run of part.matchAll(/[\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*/gu)) {
          ranges.push(arabic.range(offset + run.index, offset + run.index + run[0].length));
        }
        offset += part.length;
      }
    }
    return Decoration.set(ranges, true);
  }),
  pieces,
  focused,
  EditorView.focusChangeEffect.of((_state, value) => focus.of(value)),
  EditorView.decorations.compute([pieces, focused, "selection"], (state) => {
    const selection = state.field(focused) ? state.selection.ranges : [];
    const lines = selection.map((r) => ({
      from: state.doc.lineAt(r.from).from,
      to: state.doc.lineAt(r.to).to,
    }));
    const result = state.field(pieces).flatMap((piece) => {
      const active = (piece.revealOnLine ? lines : selection).some(
        (r) => piece.link ? r.from < piece.to && r.to > piece.from : r.from <= piece.to && r.to >= piece.from,
      );
      return active ? (piece.active ?? []) : piece.decorations;
    });
    for (const range of lines) {
      for (let at = range.from; at <= range.to;) {
        const line = state.doc.lineAt(at);
        for (const match of line.text.matchAll(/[^\S\r\n]/gu)) {
          const pos = line.from + match.index;
          result.push(
            Decoration.mark({
              class:
                match[0] === "\t" ? "cm-highlightTab" : "cm-highlightSpace",
            }).range(pos, pos + 1),
          );
        }
        if (line.to < state.doc.length)
          result.push(
            Decoration.line({ class: "notebook-live-line-end" }).range(
              line.from,
            ),
          );
        at = line.to + 1;
      }
    }
    return Decoration.set(result, true);
  }),
];

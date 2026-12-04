import { mediaId } from "../../../../shared/notebook-media";
import { attachmentNode } from "./note-media";
import {
  Facet,
  StateEffect,
  StateField,
  type Range,
  type Text,
} from "@codemirror/state";
import {
  Decoration,
  EditorView,
  GutterMarker,
  lineNumberWidgetMarker,
  WidgetType,
} from "@codemirror/view";
import { marked, type Tokens } from "marked";
import { createNoteParser, render } from "../community/editor-markdown";
import { caretOffset } from "../community/editor-caret";
import { formattedSymbol, renderNoteFragment } from "./note-renderer";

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
class FormattedToken extends WidgetType {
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
      this.token.contentsSource === other.token.contentsSource &&
      this.token.contentsTargets?.join() === other.token.contentsTargets?.join() &&
      this.block === other.block
    );
  }
  toDOM(view: EditorView) {
    const el = document.createElement(this.block ? "div" : "span");
    el.className = "notebook-live-token";
    const token = this.token;
    if (token.type === "image" || (token.type === "link" && mediaId(token.href))) {
      el.append(attachmentNode(token.type === "image", token.text, token.href));
      el.addEventListener("load", () => view.requestMeasure(), true);
    } else if (token.type === "bullet") {
      el.classList.add("notebook-live-bullet");
      el.textContent = ["•", "◦", "▪"][(token.depth ?? 0) % 3];
    } else if (token.type === "def") {
      el.textContent = token.tag + " → " + token.href;
    } else if (token.type === "symbol") {
      el.textContent = token.text;
    } else if (token.type === "footnoteReference" || token.type === "inlineFootnote") {
      el.append(
        Object.assign(document.createElement("sup"), {
          textContent: "[" + token.label + "]",
        }),
      );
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
      } else if (["footnoteDefinition", "notebookWiki", "blockquote"].includes(token.type)) {
        const body = render(this.source, true, true, true);
        if (body) el.append(...body.childNodes);
        else el.innerHTML = renderNoteFragment(this.source);
      } else {
        const template = document.createElement("template");
        template.innerHTML = renderNoteFragment(this.source);
        const content = !this.block && template.content.firstElementChild?.tagName === "P"
          ? template.content.firstElementChild : template.content;
        el.append(...content.childNodes);
      }
    }
    el.addEventListener("mousedown", (event) => {
      if (
        !(event instanceof MouseEvent) ||
        event.button !== 0 ||
        event.shiftKey
      )
        return;
      const offset = caretOffset({ value: this.source }, el, event);
      const start = view.posAtDOM(el);
      event.preventDefault();
      view.focus();
      view.dispatch({
        selection: { anchor: start + Math.min(offset, this.source.length) },
      });
    });
    el.addEventListener("click", (event) => event.preventDefault());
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
  reference?: string;
  from: number;
  to: number;
  decorations: Range<Decoration>[];
  active?: Range<Decoration>[];
  revealOnLine?: boolean;
};
function parsePieces(doc: Text) {
  const source = doc.toString();
  const pieces: Piece[] = [];
  // Marked removes one level of indentation when it tokenizes a list item.
  // Map its logical lines back to the original lines before decorating children.
  function visitList(list: Token, row: number, depth: number) {
    for (const item of list.items as Token[]) {
      const line = doc.line(row);
      const prefix =
        /^([ \t]*)([-*+]|\d+[.)])([ \t]*)(?:\[([ xX])\](?:[ \t]+|$))?/.exec(
          line.text,
        );
      if (!prefix) return;
      const marker = line.from + prefix[1].length;
      if (prefix[4] !== undefined || !list.ordered) {
        const task = prefix[4] !== undefined;
        const end = task
          ? line.from + prefix[0].trimEnd().length
          : marker + prefix[2].length;
        const widget = task
          ? new TaskMarker(prefix[4] !== " ")
          : new FormattedToken(
              { type: "bullet", raw: prefix[2], depth },
              prefix[2],
              false,
            );
        pieces.push({
          from: marker,
          to: end,
          revealOnLine: true,
          decorations: [Decoration.replace({ widget }).range(marker, end)],
        });
      }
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
        } else if (part.type !== "text") {
          const physical = doc.line(row + lineIndex);
          const pos =
            physical.to -
            logicalLines[lineIndex].length +
            offset -
            starts[lineIndex];
          if (
            pos >= physical.from &&
            source.startsWith(part.raw.replace(/\n+$/, ""), pos)
          )
            visit(part, pos, block);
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
  function sizeQuotedLines(tokens: Token[], firstLine: number, active: Range<Decoration>[]) {
    let row = firstLine;
    for (const token of tokens) {
      if (token.type === "heading") {
        active.push(Decoration.line({ class: "notebook-quote-size-" + token.depth }).range(doc.line(row).from));
      } else if (token.type === "blockquote") {
        sizeQuotedLines(token.tokens ?? [], row, active);
      }
      row += token.raw.split("\n").length - 1;
    }
  }
  function visit(t: Token, from: number, block: boolean) {
    const raw = t.raw.replace(/\n+$/, ""),
      to = from + raw.length;
    if (!raw || t.type === "space") return;
    if (t.type === "text" || t.type === "escape") {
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
          tagName: subtext ? "span" : "h" + t.depth,
          class: subtext ? "notebook-subtext" : "notebook-live-heading",
        }).range(from, to);
        const start = from + prefix[0].length;
        const end = subtext ? to : start + (anchor ? anchor.index : t.text.length);
        const decorations = [style, Decoration.replace({}).range(from, start)];
        if (end < to) decorations.push(Decoration.replace({}).range(end, to));
        pieces.push({ from, to, decorations, active: [style] });
        let pos = start;
        for (const child of t.tokens) {
          if (!source.startsWith(child.raw, pos) || pos >= end) break;
          visit(child, pos, false);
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
            pieces.push({from:start,to:end,reference:match[0],decorations:[icon],active:[icon]});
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
        del: "s",
        codespan: "code",
        superscript: "sup",
        subscript: "sub",
        link: "span",
        literalItalic: "em",
      } as Record<string, string>
    )[t.type];
    const label = t.text;
    // Locate the content after the opening delimiter, even for [x](x).
    const inset =
      t.type === "link" && raw.startsWith("[")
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
            : t.type === "link"
              ? "notebook-live-link"
              : "";
      const decorations = [
        Decoration.mark({ tagName: tag, class: cls }).range(start, end),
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
        active: [
          Decoration.mark({ tagName: tag, class: cls }).range(from, to),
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
          visit(child, pos, false);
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
    if (t.type === "blockquote" && !/^\[![a-z][a-z0-9_-]*\]/i.test(t.text) && !/\{\.callout\}/.test(t.text)) {
      sizeQuotedLines(t.tokens ?? [], doc.lineAt(from).number, active);
      const quote = Decoration.line({ class: "notebook-live-quote" });
      for (let at = doc.lineAt(from).from; at <= to; at = doc.lineAt(at).to + 1)
        active.push(quote.range(at));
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
  const labels = new Set<string>();
  let number = 0;
  parser.walkTokens(tokens, token => {
    const t = token as Token;
    if (t.type === "footnoteReference" && !labels.has(t.label)) {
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
  create: (state) => parsePieces(state.doc),
  update: (old, tr) => (tr.docChanged ? parsePieces(tr.newDoc) : old),
});
export function referenceAt(state: import("@codemirror/state").EditorState, from: number) {
  return state.field(pieces).find(piece => piece.from === from && piece.reference)?.reference;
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

export const liveMarkdown = [
  lineNumberWidgetMarker.of((view, widget, block) => {
    if (!(widget instanceof FormattedToken) || !widget.block) return null;
    const first = view.state.doc.lineAt(block.from).number;
    const last = view.state.doc.lineAt(block.to).number;
    return new BlockLineNumber(
      first === last ? String(first) : first + "–" + last,
    );
  }),
  EditorView.decorations.compute(["doc"], (state) => {
    const ranges: Range<Decoration>[] = [];
    const direction = Decoration.line({ attributes: { dir: "auto" } });
    const arabic = Decoration.mark({ class: "notebook-arabic" });
    const ayahMarker = Decoration.mark({class:"quran-ayah-end-marker", attributes:{lang:"ar",dir:"rtl"}});
    for (let i = 1; i <= state.doc.lines; i++) {
      const line = state.doc.line(i);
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
        (r) => r.from <= piece.to && r.to >= piece.from,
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

import * as marked from "marked";
import { parallelText } from "./share-formatting.js";
export function safeLink(value: string | null) {
  try {
    const u = new URL(value || "", location.origin);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? value : null;
  } catch (_) {
    return null;
  }
}
export const escape = (text: string) =>
  text
    .replace(/([\\`*_{}\[\]<>#|~^])/g, "\\$1")
    .replace(/^([ \t]*)([-+] |\d+\. )/gm, "$1\\$2");
export function plainMarkdownLine(line: string) {
  line = line
    .replace(/^(?:[ \t]*(?:#{1,6}|-#|>|[-+*]|\d+[.)])[ \t]+)+/, "")
    .replace(/^\[[ xX]\][ \t]+/, "");
  line = line
    .replace(
      /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
      (_, target, label) => label || target,
    )
    .replace(/\[\^[^\]]+\]/g, "");
  const read = (tokens: marked.Tokens.Generic[]): string =>
    tokens
      .map((t) =>
        t.type === "html" ? "" : t.tokens ? read(t.tokens) : t.text || "",
      )
      .join("");
  let text = read(marked.Lexer.lexInline(line));
  for (let n = 0; n < 3; n++)
    text = text.replace(/(==|__|\*\*|~~|[*_~^`])([^\n]+?)\1/g, "$2");
  return text
    .replace(/\\([\\`*_{}\[\]<>#|~^])/g, "$1")
    .replace(/\s*\|\|\s*/g, " ")
    .replace(/^(?:[ \t]*(?:#{1,6}|-#|>|[-+*]|\d+[.)])[ \t]+)+/, "");
}
function footnoteRow(label: string, contents: HTMLElement) {
  const row = document.createElement("div");
  row.dataset.footnote = label;
  row.className = "community-edit-footnote";
  const caption = document.createElement("span");
  caption.className = "community-footnote-label";
  caption.contentEditable = "false";
  caption.textContent = "Footnote " + label;
  const body = document.createElement("div");
  body.className = "community-footnote-body";
  body.dir = "auto";
  body.setAttribute("aria-label", "Footnote " + label);
  body.append(...contents.childNodes);
  row.append(caption, body);
  return row;
}
export function reconcileFootnotes(root: HTMLElement) {
  const labels = new Map();
  for (const marker of root.querySelectorAll<HTMLElement>(
    "[data-footnote-ref]",
  )) {
    const label = marker.dataset.footnoteRef!;
    if (!labels.has(label))
      labels.set(
        label,
        /^[٠-٩۰-۹]+$/.test(label) ? label : String(labels.size + 1),
      );
    const number = labels.get(label),
      text = "[" + number + "]";
    if (marker.textContent !== text) marker.textContent = text;
    marker.classList.add("footnote-ref");
    marker.tabIndex = 0;
    marker.setAttribute("aria-label", "Footnote " + number);
  }
  root.querySelectorAll<HTMLElement>("[data-footnote]").forEach((row) => {
    const number = labels.get(row.dataset.footnote) ??
      (row.dataset.noteDefinition !== undefined ? row.dataset.footnote : undefined);
    row.classList.toggle("community-orphan-footnote", !number);
    const caption = row.querySelector(".community-footnote-label");
    const text = number
      ? number + "."
      : "Orphaned footnote " + row.dataset.footnote;
    if (caption && caption.textContent !== text) caption.textContent = text;
  });
}
export function styleContent(root: HTMLElement, editing = false) {
  const direction = (text: string) =>
    /\p{Script_Extensions=Arabic}/u.test(text.match(/\p{L}/u)?.[0] || "")
      ? "rtl"
      : "ltr";
  // Keep DOM boundary points, including empty paragraphs and positions after
  // a BR. A document-wide text offset cannot distinguish those positions.
  const selection = root.isConnected ? window.getSelection() : null;
  const points: [Node, number][] =
    selection?.focusNode &&
    selection.anchorNode &&
    root.contains(selection.anchorNode) &&
    root.contains(selection.focusNode)
      ? [
          [selection.anchorNode, selection.anchorOffset],
          [selection.focusNode, selection.focusOffset],
        ]
      : [];
  let moved = false;
  const remap = (old: Node, resolve: (offset: number) => [Node, number]) =>
    points.forEach((point) => {
      if (point[0] === old) {
        [point[0], point[1]] = resolve(point[1]);
        moved = true;
      }
    });
  root.querySelectorAll<HTMLElement>("blockquote").forEach((quote) => {
    if (
      quote.closest("[data-notebook-raw]") ||
      [...quote.children].some((el) =>
        /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|TABLE)$/.test(el.tagName),
      )
    )
      return;
    const paragraph = document.createElement("p");
    paragraph.append(...quote.childNodes);
    quote.append(paragraph);
    moved = true;
    remap(quote, (offset) => [paragraph, offset]);
  });
  // Native undo retains references to edited text nodes. Never replace those
  // nodes during input; the Unicode font face handles newly typed Arabic.
  if (!editing) {
    const arabic =
      /۝[٠-٩۰-۹]+|[\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*/gu;
    root.querySelectorAll<HTMLElement>(".notebook-arabic").forEach((span) => {
      if (span.closest("[data-notebook-raw]")) return;
      if (
        !/^[\p{Script_Extensions=Arabic}\u200c\u200d \t]+$/u.test(
          span.textContent,
        )
      ) {
        const parent = span.parentNode!,
          index = [...parent.childNodes].indexOf(span);
        remap(span, (offset) => [parent, index + offset]);
        span.replaceWith(...span.childNodes);
        moved = true;
      }
    });
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
      texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      if (
        text.parentElement?.closest(
          '.notebook-arabic,.quran-ayah-end-marker,[data-notebook-raw],[contenteditable="false"],.community-footnote-label',
        )
      )
        continue;
      const matches = [...text.data.matchAll(arabic)];
      if (!matches.length) continue;
      const fragment = document.createDocumentFragment();
      let offset = 0;
      for (const match of matches) {
        if (match.index > offset)
          fragment.append(
            document.createTextNode(text.data.slice(offset, match.index)),
          );
        const span = document.createElement("span");
        if (match[0].startsWith("۝")) {
          span.className = "quran-ayah-end-marker";
          span.lang = "ar";
          span.dir = "rtl";
        } else span.className = "notebook-arabic";
        span.textContent = match[0];
        fragment.append(span);
        offset = match.index + match[0].length;
      }
      if (offset < text.length)
        fragment.append(document.createTextNode(text.data.slice(offset)));
      remap(text, (position) => {
        const walk = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
        let node,
          last: Text = text;
        while ((node = walk.nextNode() as Text | null)) {
          last = node;
          if (position <= node.length) return [node, position];
          position -= node.length;
        }
        return [last, last.length];
      });
      text.replaceWith(fragment);
      moved = true;
    }
  }
  root.querySelectorAll<HTMLElement>(".notebook-arabic").forEach((span) => {
    span.classList.toggle(
      "notebook-edit-mixed",
      !/^\p{Script_Extensions=Arabic}[\p{Script_Extensions=Arabic}\u200c\u200d \t]*$/u.test(
        span.textContent,
      ),
    );
  });
  root.querySelectorAll<HTMLElement>("u").forEach((underline) => {
    underline.style.textDecoration = "none";
    const walker = document.createTreeWalker(underline, NodeFilter.SHOW_TEXT),
      texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      let span = text.parentElement!;
      if (!span.hasAttribute("data-underline-run")) {
        span = document.createElement("span");
        span.dataset.underlineRun = "";
        text.before(span);
        span.append(text);
        moved = true;
      }
      const letters = text.data.match(/\p{L}/gu) || [];
      span.style.textDecoration =
        letters.length &&
        letters.every((letter) => /\p{Script_Extensions=Arabic}/u.test(letter))
          ? "overline"
          : "underline";
    }
  });
  // A heading in the first column supplies the displayed level for both cells.
  // Remember the second cell's authored block so editing its text preserves the Markdown.
  for (const row of root.querySelectorAll<HTMLElement>(
    ".community-edit-parallel",
  )) {
    const left = row.firstElementChild?.firstElementChild;
    const right = row.children[1]?.firstElementChild;
    if (
      !(right instanceof HTMLElement) ||
      !right.matches("p,h1,h2,h3,h4,h5,h6")
    )
      continue;
    const authored = right.dataset.parallelBlock || right.localName;
    const display = left?.matches("h1,h2,h3,h4,h5,h6")
      ? left.localName
      : authored;
    if (display === right.localName) continue;
    const block = document.createElement(display);
    for (const attr of right.attributes)
      block.setAttribute(attr.name, attr.value);
    if (display !== authored) block.dataset.parallelBlock = authored;
    else delete block.dataset.parallelBlock;
    remap(right, (offset) => [block, offset]);
    block.append(...right.childNodes);
    right.replaceWith(block);
    moved = true;
  }
  if (selection && moved && points.length)
    selection.setBaseAndExtent(...points[0], ...points[1]);
  const shift = root.querySelector("h1") ? 1 : 0;
  root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6").forEach((h) => {
    h.dataset.articleHeading = String(
      Math.min(6, Number(h.tagName[1]) + shift),
    );
  });
  root
    .querySelectorAll<HTMLElement>(
      "p,li,blockquote,h1,h2,h3,h4,h5,h6,.notebook-rich-line",
    )
    .forEach((el) => {
      if (el.closest("[data-notebook-raw]")) return;
      let text = el.textContent;
      if (el.tagName === "LI") {
        const own = el.cloneNode(true) as HTMLElement;
        own
          .querySelectorAll("ul,ol,blockquote")
          .forEach((node) => node.remove());
        text = own.textContent;
      }
      el.dir = direction(text);
      el.classList.toggle(
        "notebook-edit-has-arabic",
        editing &&
          /\p{Script_Extensions=Arabic}/u.test(el.textContent) &&
          !el.querySelector(".notebook-arabic:not(.notebook-edit-mixed)"),
      );
    });
  root
    .querySelectorAll<HTMLElement>(
      ".notebook-quote-section,.notebook-quote-switch",
    )
    .forEach((el) =>
      el.classList.remove("notebook-quote-section", "notebook-quote-switch"),
    );
  root.querySelectorAll<HTMLElement>("blockquote").forEach((quote) => {
    if (quote.closest("[data-notebook-raw]")) return;
    if (quote.dataset.calloutKind) {
      quote.classList.remove("notebook-edit-quote");
      const title = quote.querySelector(":scope > .markdown-callout-title");
      quote.dir = direction(title?.textContent || quote.textContent);
      quote
        .querySelectorAll(":scope > .markdown-callout-title")
        .forEach((node) => {
          if (node !== title) node.classList.remove("markdown-callout-title");
        });
      return;
    }
    quote.classList.add("notebook-edit-quote");
    let previous = null;
    for (const child of quote.children) {
      if (child.tagName === "BLOCKQUOTE") {
        previous = null;
        continue;
      }
      const sections = child.querySelectorAll(":scope > .notebook-rich-line");
      for (const section of sections.length ? sections : [child]) {
        if (!(section instanceof HTMLElement)) continue;
        section.dir = direction(section.textContent);
        section.classList.add("notebook-quote-section");
        if (previous && previous.dir !== section.dir)
          section.classList.add("notebook-quote-switch");
        previous = section;
      }
    }
  });
}
export function createNoteParser() {
  const split = parallelText.separator;
  const parser = new marked.Marked({ breaks: true });
  parser.use({
    extensions: [
      {
        name: "hiddenNote",
        level: "block",
        start(src) {
          return /^ {0,3}%%(?:[^\n]*?%%)?[ \t]*(?:\n|$)/m.exec(src)?.index;
        },
        tokenizer(src: string) {
          const single = /^ {0,3}%%([^\n]*?)%%[ \t]*(?:\n|$)/.exec(src);
          if (single)
            return {
              type: "hiddenNote",
              raw: single[0],
              text: single[1].trim(),
              singleLine: true,
            };
          const open = /^ {0,3}%%[ \t]*(?:\n|$)/.exec(src);
          if (!open) return;
          const rest = src.slice(open[0].length),
            close = /^ {0,3}%%[ \t]*(?:\n|$)/m.exec(rest);
          return {
            type: "hiddenNote",
            raw:
              open[0] +
              (close ? rest.slice(0, close.index + close[0].length) : rest),
            text: (close ? rest.slice(0, close.index) : rest).replace(
              /\n$/,
              "",
            ),
          };
        },
      },
      {
        name: "literalItalic",
        level: "inline",
        start(src) {
          return src.indexOf("<em>");
        },
        tokenizer(src: string) {
          const m = /^<em>([^\n]*?)<\/em>/.exec(src);
          if (m)
            return {
              type: "literalItalic",
              raw: m[0],
              tokens: this.lexer.inlineTokens(m[1]),
            };
        },
      },
      {
        name: "notebookWiki",
        level: "inline",
        start(src) {
          return src.indexOf("[[");
        },
        tokenizer(src: string) {
          const m = /^\[\[([^\[\]|\r\n]+)(?:\|([^\[\]\r\n]+))?\]\]/.exec(src);
          if (m && m[1].trim() && (m[2] === undefined || m[2].trim()))
            return {
              type: "notebookWiki",
              raw: m[0],
              target: m[1].trim(),
              label: (m[2] || m[1]).trim(),
            };
        },
      },
      ...[
        ["subscript", "~"],
        ["superscript", "^"],
      ].map(([name, marker]) => ({
        name,
        level: "inline" as const,
        start(src: string) {
          return src.indexOf(marker);
        },
        tokenizer(src: string) {
          if (src[0] !== marker || src[1] === marker) return;
          let text = "",
            at = 1;
          for (; at < src.length; at++) {
            const char = src[at];
            if (char === marker) {
              if (text && src[at + 1] !== marker)
                return { type: name, raw: src.slice(0, at + 1), text };
              return;
            }
            if (
              char === "\\" &&
              at + 1 < src.length &&
              !/[\r\n]/.test(src[at + 1])
            ) {
              const next = src[++at],
                code = next.charCodeAt(0);
              text +=
                code === 32 ||
                (code >= 33 && code <= 47) ||
                (code >= 58 && code <= 64) ||
                (code >= 91 && code <= 96) ||
                (code >= 123 && code <= 126)
                  ? next
                  : "\\" + next;
              continue;
            }
            if (/\s/.test(char)) return;
            text += char;
          }
        },
      })),
      {
        name: "footnoteDefinition",
        level: "block",
        start(src) {
          return /^ {0,3}\[\^[^\]\s]+\]:/m.exec(src)?.index;
        },
        tokenizer(src: string) {
          const match = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*([^\n]*)(?:\n|$)/.exec(
            src,
          );
          if (!match) return;
          let raw = match[0],
            text = match[2],
            rest = src.slice(raw.length),
            part;
          while (
            (part = /^(?:[ \t]*\n)*(?: {4}|\t)[^\n]*(?:\n|$)/.exec(rest))
          ) {
            raw += part[0];
            text +=
              "\n" + part[0].replace(/^(?: {4}|\t)/gm, "").replace(/\n$/, "");
            rest = rest.slice(part[0].length);
          }
          if (/\[\^[^\]]+\]/.test(text))
            throw Error("Nested footnotes use Markdown");
          return { type: "footnoteDefinition", raw, label: match[1], text };
        },
      },
      {
        name: "footnoteReference",
        level: "inline",
        start(src) {
          return src.indexOf("[^");
        },
        tokenizer(src: string) {
          const match = /^\[\^([^\]\s]+)\]/.exec(src);
          if (match)
            return {
              type: "footnoteReference",
              raw: match[0],
              label: match[1],
            };
        },
      },
      {
        name: "subtext",
        level: "block",
        start(src) {
          return /^-# /m.exec(src)?.index;
        },
        tokenizer(src: string) {
          const match = /^-# ([^\n]*)(?:\n|$)/.exec(src);
          if (match)
            return {
              type: "subtext",
              raw: match[0],
              tokens: this.lexer.inlineTokens(match[1]),
            };
        },
      },
      {
        name: "highlight",
        level: "inline",
        start(src) {
          return src.indexOf("==");
        },
        tokenizer(src: string) {
          const match = /^==(?=\S)([^\n]+?\S|\S)==/.exec(src);
          if (match)
            return {
              type: "highlight",
              raw: match[0],
              tokens: this.lexer.inlineTokens(match[1]),
            };
        },
      },
      {
        name: "center",
        level: "block",
        start(src) {
          const match = /^<center>[ \t]*\n/im.exec(src);
          return match?.index;
        },
        tokenizer(src: string) {
          const match =
            /^<center>[ \t]*\n([\s\S]*?)\n<\/center>[ \t]*(?:\n|$)/i.exec(
              src,
            );
          if (match && !/<\/?center>/i.test(match[1]))
            return { type: "center", raw: match[0], text: match[1] };
        },
      },
    ],
  });
  if (split)
    parser.use({
      extensions: [
        {
          name: "parallel",
          level: "block",
          start(src) {
            let offset = 0;
            for (const line of src.split("\n")) {
              if (split(line) >= 0) return offset;
              offset += line.length + 1;
            }
          },
          tokenizer(src) {
            const line = src.split("\n")[0],
              at = split(line);
            if (at < 0 || /^ {4}|^\t/.test(line)) return;
            return {
              type: "parallel",
              raw: line + (src[line.length] === "\n" ? "\n" : ""),
              left: line.slice(0, at),
              right: line.slice(at + 2),
            };
          },
        },
      ],
    });
  return parser;
}
export function render(
  markdown: string,
  propheticSpeech = true,
  privateBody = false,
  notebookEditor = false,
) {
  const guarded = markdown
    .replace(
      /^ {0,3}%%[ \t]*\n[\s\S]*?(?:^ {0,3}%%[ \t]*(?:\n|$)|(?![\s\S]))/gm,
      "hidden note\n",
    )
    .replace(/^ {0,3}%%[^\n]*?%%[ \t]*$/gm, "hidden note")
    .replace(/\[\^[^\]\s]+\]/g, "footnote")
    .replace(/quran:[a-z][a-z0-9_-]*:\d/gi, "quran:1:1");
  if (
    !marked ||
    (!privateBody &&
      (/(?<!\\)\^\[/.test(markdown) ||
        /^---[ \t]*\r?\n/.test(markdown) ||
        /[{}]|:[a-z_+-]+:|^\s*[:~] |^\s*\[[^\]]+\]:/m.test(
          guarded
            .replace(/\{\.callout\}/g, "")
            .replace(/^ {0,3}(?:_[ \t]*){3,}$/gm, ""),
        )))
  )
    return null;
  const root = document.createElement("div");
  let parser: marked.Marked;
  const definitions = new Map();
  function append(tokens: marked.Tokens.Generic[], parent: HTMLElement) {
    let blankTail = 0,
      seenBlock = false;
    for (const t of tokens) {
      if (t.type === "space") {
        blankTail += (t.raw.match(/\n/g) || []).length;
        continue;
      }
      if (seenBlock && blankTail >= 3) {
        const spacer = document.createElement("p");
        spacer.className = "markdown-spacer";
        spacer.dataset.markdownSpacer = "true";
        spacer.append(document.createElement("br"));
        parent.append(spacer);
      }
      seenBlock = true;
      blankTail = (t.raw?.match(/(?:\n[ \t]*)+$/)?.[0].match(/\n/g) || [])
        .length;
      if (t.type === "hiddenNote") {
        const block = document.createElement("div");
        block.className = "notebook-hidden-text";
        block.dataset.noteHidden = "true";
        if (t.singleLine) block.dataset.hiddenSingleLine = "true";
        block.setAttribute("aria-label", "Hidden from sharing and printing");
        const formatted = render(t.text, propheticSpeech, true, notebookEditor);
        if (!formatted) throw Error("Unsupported private Markdown");
        block.append(...formatted.childNodes);
        parent.append(block);
        continue;
      }
      if (t.type === "space") continue;
      if (
        t.type === "blockquote" &&
        t.tokens?.[0]?.type === "paragraph" &&
        (/^\[![a-z][a-z0-9_-]*\]/i.test(t.text) || /\{\.callout\}/.test(t.text))
      ) {
        const marker = /^\[!([a-z][a-z0-9_-]*)\][ \t]*/i.exec(t.text),
          kind = marker ? marker[1].toLowerCase() : "note";
        const clean = t.text
          .replace(/[ \t]*\{\.callout\}/g, "")
          .replace(/^\[![a-z][a-z0-9_-]*\][ \t]*/i, "");
        const newline = clean.indexOf("\n"),
          title = (newline < 0 ? clean : clean.slice(0, newline)).trim(),
          body = newline < 0 ? "" : clean.slice(newline + 1);
        const quote = document.createElement("blockquote");
        quote.className = "markdown-callout markdown-callout-" + kind;
        quote.dataset.calloutKind = kind;
        quote.dataset.calloutRaw = t.raw.trimEnd();
        const heading = document.createElement("p");
        heading.className = "markdown-callout-title";
        const defaultTitle = kind.charAt(0).toUpperCase() + kind.slice(1);
        append(
          new marked.Lexer(parser.defaults).inlineTokens(title || defaultTitle),
          heading,
        );
        quote.append(heading);
        if (!title) quote.dataset.calloutDefaultTitle = defaultTitle;
        append(parser.lexer(body), quote);
        parent.append(quote);
        continue;
      }

      if (t.type === "footnoteDefinition") {
        if (definitions.has(t.label))
          throw Error("Duplicate footnote definition");
        const content = document.createElement("div");
        append(parser.lexer(t.text), content);
        const row = footnoteRow(t.label, content);
        row.dataset.footnoteRaw = t.raw.trimEnd();
        row.dataset.footnoteHtml = row.querySelector(
          ".community-footnote-body",
        )!.innerHTML;
        if (notebookEditor) {
          row.dataset.noteDefinition = "";
          parent.append(row);
        }
        definitions.set(t.label, row);
        continue;
      }
      if (t.type === "notebookWiki") {
        const link = document.createElement("a");
        link.dataset.wikiTarget = t.target;
        link.dataset.wikiRaw = t.raw;
        link.dataset.wikiLabel = t.label;
        link.href = "/notebook?note=" + encodeURIComponent(t.target);
        link.title = t.target;
        link.textContent = t.label;
        parent.append(link);
        continue;
      }
      if (t.type === "footnoteReference") {
        const marker = document.createElement("sup");
        marker.dataset.footnoteRef = t.label;
        marker.contentEditable = "false";
        marker.textContent = "[" + t.label + "]";
        marker.setAttribute("aria-label", "Footnote " + t.label);
        parent.append(marker);
        continue;
      }
      if (t.type === "subscript" || t.type === "superscript") {
        const el = document.createElement(
          t.type === "subscript" ? "sub" : "sup",
        );
        el.textContent = t.text;
        parent.append(el);
        continue;
      }
      if (t.type === "subtext") {
        const el = document.createElement("p");
        el.className = "notebook-subtext";
        el.dir = "auto";
        append(t.tokens || [], el);
        parent.append(el);
        continue;
      }
      if (t.type === "center") {
        const el = document.createElement("center");
        append(parser.lexer(t.text), el);
        parent.append(el);
        continue;
      }
      if (t.type === "parallel") {
        const row = document.createElement("div");
        row.className = "notebook-parallel community-edit-parallel";
        row.dir = "ltr";
        for (const [index, text] of [t.left, t.right].entries()) {
          const cell = document.createElement("div");
          cell.className =
            "notebook-parallel-cell community-edit-parallel-cell";
          cell.dir = "auto";
          cell.setAttribute(
            "aria-label",
            index ? "Second column" : "First column",
          );
          append(parser.lexer(text.trim()), cell);
          if (!cell.childNodes.length)
            cell.append(document.createElement("br"));
          row.append(cell);
        }
        row.dataset.parallelSource = t.raw.replace(/\n$/, "");
        row.dataset.parallelHtml = row.innerHTML;
        parent.append(row);
        continue;
      }
      if (t.type === "text" || t.type === "escape") {
        if (t.tokens) append(t.tokens, parent);
        else {
          const decoded = document.createElement("textarea");
          decoded.innerHTML = t.text.replace(/</g, "&lt;");
          parent.append(document.createTextNode(decoded.value));
        }
        continue;
      }
      const tags: Record<string, string> = {
        hr: "hr",
        highlight: "mark",
        paragraph: "p",
        strong: "strong",
        em: "em",
        literalItalic: "em",
        del: "s",
        codespan: "code",
        br: "br",
        blockquote: "blockquote",
        heading: "h" + t.depth,
        link: "a",
        list: t.ordered ? "ol" : "ul",
        list_item: "li",
      };
      if (!tags[t.type] || t.task || t.title)
        throw Error("Use Markdown for this content");
      const el = document.createElement(
        t.type === "strong" && t.raw.startsWith("__") ? "u" : tags[t.type],
      );
      if (propheticSpeech && t.type === "em")
        el.className = t.raw.startsWith("*")
          ? "source-prophetic-speech"
          : "source-italic";
      if (t.type === "literalItalic") el.className = "source-italic";
      if (["paragraph", "heading", "list_item", "blockquote"].includes(t.type))
        el.dir = "auto";
      if (t.type === "link") {
        const href = safeLink(t.href);
        if (!href) throw Error("Unsafe link");
        el.setAttribute("href", href);
      }
      if (t.type === "list" && t.ordered && t.start !== 1)
        (el as HTMLOListElement).start = t.start;
      if (t.type === "codespan") el.textContent = t.text;
      else if (t.type !== "br") append(t.items || t.tokens || [], el);
      if (
        (t.type === "paragraph" ||
          (t.type === "list_item" &&
            !el.querySelector("p,ul,ol,blockquote"))) &&
        el.querySelector("br")
      ) {
        // Give each authored line its own bidi paragraph without adding blank
        // lines to the stored Markdown. Clone inline ancestors across breaks.
        const lines = [],
          breaks = [...el.querySelectorAll("br")];
        const range = document.createRange();
        range.setStart(el, 0);
        for (const br of breaks) {
          range.setEndBefore(br);
          const line = document.createElement("span");
          line.className = "notebook-rich-line";
          line.dir = "auto";
          line.append(range.cloneContents());
          lines.push(line);
          range.setStartAfter(br);
        }
        range.setEnd(el, el.childNodes.length);
        const line = document.createElement("span");
        line.className = "notebook-rich-line";
        line.dir = "auto";
        line.append(range.cloneContents());
        lines.push(line);
        el.replaceChildren(...lines);
      }
      parent.append(el);
    }
  }
  try {
    parser = createNoteParser();
    append(parser.lexer(markdown), root);
    if (notebookEditor) {
      for (const heading of root.querySelectorAll<HTMLElement>("blockquote :is(h1,h2,h3,h4,h5,h6)")) {
        const paragraph = document.createElement("p");
        paragraph.className = "notebook-quote-size-" + heading.tagName[1];
        paragraph.dir = heading.dir;
        paragraph.append(...heading.childNodes);
        heading.replaceWith(paragraph);
      }
    }
    if (!notebookEditor) {
      for (const marker of root.querySelectorAll<HTMLElement>(
        "[data-footnote-ref]",
      ))
        if (
          !marker.closest("[data-note-hidden]") &&
          !definitions.has(marker.dataset.footnoteRef!)
        ) {
          const content = document.createElement("p");
          content.textContent = "Footnote text";
          const holder = document.createElement("div");
          holder.append(content);
          definitions.set(
            marker.dataset.footnoteRef!,
            footnoteRow(marker.dataset.footnoteRef!, holder),
          );
        }
      root.append(...definitions.values());
    }
    reconcileFootnotes(root);
    styleContent(root);
    [...root.querySelectorAll<HTMLElement>("[data-callout-kind]")]
      .reverse()
      .forEach((quote) => {
        quote.dataset.calloutContent = serialize(quote);
      });
    root.querySelectorAll<HTMLElement>("[data-footnote]").forEach((row) => {
      if (row.dataset.footnoteRaw !== undefined)
        row.dataset.footnoteHtml = row.querySelector(
          ".community-footnote-body",
        )!.innerHTML;
    });
    return root;
  } catch (_) {
    return null;
  }
}
export function serialize(root: HTMLElement): string {
  function adjacentText(node: Node, direction: "before" | "after") {
    for (
      let current: Node | null = node;
      current && current !== root;
      current = current.parentElement
    ) {
      const sibling =
        direction === "before" ? current.previousSibling : current.nextSibling;
      if (sibling) return sibling.textContent || "";
      if (
        current.parentElement?.matches("p,div,li,h1,h2,h3,h4,h5,h6,blockquote")
      )
        break;
    }
    return "";
  }
  const preserved: string[] = [];
  const rawPrefix =
    "NOTEBOOKRAW" + Math.random().toString(36).slice(2) + "BLOCK";
  const referenced = new Set(
    Array.from(
      root.querySelectorAll<HTMLElement>("[data-footnote-ref]"),
      (el) => el.dataset.footnoteRef,
    ),
  );
  function contents(parent: Element) {
    let result = "";
    for (const child of parent.childNodes) {
      if (
        child instanceof HTMLElement &&
        /^(P|DIV|H[1-6]|HR|BLOCKQUOTE|CENTER|UL|OL)$/.test(child.tagName) &&
        result &&
        !result.endsWith("\n")
      )
        result += "\n\n";
      result += read(child);
    }
    return result;
  }
  function read(el: Node): string {
    if (el.nodeType === 3)
      return escape((el.nodeValue || "").replace(/\u00a0/g, " "));
    if (!(el instanceof HTMLElement)) return "";
    if (el.hasAttribute("data-markdown-spacer") && !el.textContent.trim())
      return rawPrefix + "SPACER";
    if (el.hasAttribute("data-note-hidden")) {
      const text = serialize(el).trim();
      return el.dataset.hiddenSingleLine &&
        !text.includes("\n") &&
        !text.includes("%%")
        ? "%% " + text + " %%\n\n"
        : "%%\n" + text + "\n%%\n\n";
    }
    if (el.dataset.wikiTarget !== undefined)
      return el.textContent === el.dataset.wikiLabel && el.dataset.wikiRaw
        ? el.dataset.wikiRaw
        : "[[" + el.dataset.wikiTarget + "|" + el.textContent + "]]";
    if (el.dataset.notebookRaw !== undefined) {
      const index = preserved.push(el.dataset.notebookRaw.trimEnd()) - 1;
      return rawPrefix + index + "END\n\n";
    }
    if (
      el.classList.contains("community-footnote-label") ||
      el.hasAttribute("data-heading-fold")
    )
      return "";
    if (el.dataset.footnoteRef) return "[^" + el.dataset.footnoteRef + "]";
    if (el.dataset.footnote) {
      const body = el.querySelector(".community-footnote-body") || el,
        text = contents(body).trim();
      if (el.dataset.noteDefinition === undefined && !referenced.has(el.dataset.footnote))
        return (
          "Orphaned footnote (" +
          escape(el.dataset.footnote) +
          "): " +
          text +
          "\n\n"
        );
      if (body.innerHTML === el.dataset.footnoteHtml)
        return el.dataset.footnoteRaw + "\n\n";
      return (
        "[^" +
        el.dataset.footnote +
        "]: " +
        text.replace(/\n/g, "\n    ") +
        "\n\n"
      );
    }
    if (el.classList.contains("community-edit-parallel")) {
      if (el.innerHTML === el.dataset.parallelHtml)
        return el.dataset.parallelSource + "\n\n";
      return (
        Array.from(el.children, (cell) =>
          contents(cell).trim().replace(/\n+/g, " "),
        ).join(" || ") + "\n\n"
      );
    }
    if (el.hasAttribute("data-markdown-boundary"))
      return contents(el).replace(/\u200b/g, "");
    if (el.classList.contains("notebook-rich-line"))
      return contents(el) + (el.nextSibling ? "\n" : "");
    if (el.classList.contains("notebook-subtext"))
      return "-# " + contents(el).trim() + "\n\n";
    const text = () => contents(el);
    const wrap = (marker: string) => {
      const s = text();
      return s.replace(
        /^(\s*)([\s\S]*?)(\s*)$/,
        (_, a, b, c) => a + (b ? marker + b + marker : "") + c,
      );
    };
    switch (el.dataset.parallelBlock?.toUpperCase() || el.tagName) {
      case "SUB":
      case "SUP": {
        const marker = el.tagName === "SUB" ? "~" : "^";
        return marker + escape(el.textContent).replace(/ /g, "\\ ") + marker;
      }
      case "HR":
        return "***\n\n";
      case "BR":
        return "\n";
      case "CENTER":
        return "<center>\n" + text().trim() + "\n</center>\n\n";
      case "MARK":
        return wrap("==");
      case "U":
        return wrap("__");
      case "B":
      case "STRONG":
        return wrap("**");
      case "I":
      case "EM": {
        const marker = el.classList.contains("source-prophetic-speech")
          ? "*"
          : root.dataset.propheticSpeech !== undefined
            ? "_"
            : "*";
        // Underscores cannot delimit emphasis inside a word. Retain exact
        // document text with the supported attribute-free italic form.
        if (
          marker === "_" &&
          (/[\p{L}\p{N}]$/u.test(adjacentText(el, "before")) ||
            /^[\p{L}\p{N}]/u.test(adjacentText(el, "after")))
        )
          return "<em>" + text() + "</em>";
        return wrap(marker);
      }
      case "S":
      case "STRIKE":
      case "DEL":
        return wrap("~~");
      case "CODE": {
        const t = el.textContent;
        const ticks = "`".repeat(
          Math.max(0, ...(t.match(/`+/g) || []).map((s) => s.length)) + 1,
        );
        return ticks + " " + t + " " + ticks;
      }
      case "A": {
        const href = safeLink(el.getAttribute("href"));
        return href
          ? "[" +
              text() +
              "](" +
              href.replace(/\(/g, "%28").replace(/\)/g, "%29") +
              ")"
          : text();
      }
      case "P":
      case "DIV":
        const quoteSize = /(?:^|\s)notebook-quote-size-([1-6])(?:\s|$)/.exec(el.className);
        if (quoteSize) return "#".repeat(Number(quoteSize[1])) + " " + text() + "\n\n";
        if (
          el.parentElement === root &&
          el.previousElementSibling &&
          el.nextElementSibling &&
          !el.textContent.trim() &&
          !el.querySelector("img,hr,table,[data-notebook-raw]")
        )
          return rawPrefix + "SPACER";
        return text() + "\n\n";
      case "H1":
      case "H2":
      case "H3":
      case "H4":
      case "H5":
      case "H6":
        return (
          "#".repeat(Number((el.dataset.parallelBlock || el.tagName)[1])) +
          " " +
          text() +
          "\n\n"
        );
      case "BLOCKQUOTE": {
        if (el.dataset.calloutKind) {
          const current = text()
            .replace(/\n{3,}/g, "\n\n")
            .trim();
          if (current === el.dataset.calloutContent)
            return el.dataset.calloutRaw + "\n\n";
          const title = el.querySelector(":scope > .markdown-callout-title");
          const heading = title ? read(title).trim() : "";
          const body = Array.from(el.childNodes)
            .filter((node) => node !== title)
            .map(read)
            .join("")
            .trim();
          const label =
            heading === el.dataset.calloutDefaultTitle ? "" : heading;
          return (
            (
              "[!" +
              el.dataset.calloutKind +
              "]" +
              (label ? " " + label : "") +
              (body ? "\n\n" + body : "")
            )
              .split("\n")
              .map((line) => "> " + line)
              .join("\n") + "\n\n"
          );
        }
        if (
          !Array.from(el.children).some(
            (child) =>
              child instanceof HTMLElement &&
              child.dataset.quoteLine === "true",
          )
        )
          return (
            text()
              .trim()
              .split("\n")
              .map((line) => "> " + line)
              .join("\n") + "\n\n"
          );
        let quote = "";
        for (const child of el.childNodes) {
          const part = read(child).trimEnd();
          if (!part && child.nodeType !== 1) continue;
          if (quote)
            quote +=
              child instanceof HTMLElement && child.dataset.quoteLine === "true"
                ? "\n"
                : "\n\n";
          quote += part;
        }
        return (
          quote
            .trim()
            .split("\n")
            .map((line) => "> " + line)
            .join("\n") + "\n\n"
        );
      }
      case "UL":
      case "OL": {
        let number = Number(el.getAttribute("start")) || 1,
          indent = el.tagName === "OL" ? String(number).length + 2 : 2;
        return (
          Array.from(el.children)
            .map((child) => {
              // Chrome's native indent command creates sibling lists inside a list.
              // Serialize these like a nested list without mutating native undo state.
              if (child.matches("ul,ol"))
                return read(child)
                  .trimEnd()
                  .split("\n")
                  .map((line) => " ".repeat(indent) + line)
                  .join("\n");
              const prefix =
                el.tagName === "OL" ? String(number++) + ". " : "- ";
              indent = prefix.length;
              const body = Array.from(child.childNodes)
                .map((node) =>
                  node instanceof Element && node.matches("ul,ol")
                    ? "\n" + read(node).trimEnd()
                    : read(node),
                )
                .join("")
                .trim();
              return prefix + body.replace(/\n/g, "\n" + " ".repeat(indent));
            })
            .join("\n") + "\n\n"
        );
      }
      default:
        return text();
    }
  }
  let result = contents(root)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  result = result
    .replace(new RegExp("\\n*" + rawPrefix + "SPACER\\n*", "g"), "\n\n\n")
    .trim();
  preserved.forEach((raw, index) => {
    result = result.replace(rawPrefix + index + "END", () => raw);
  });
  return result;
}

import { markedColor, plainTextMarkdown } from "../../shared/marked-color";
import { parseWikiLink } from "../../../../shared/notebook-links";
import * as marked from "marked";
import { parallelSeparator as split } from "../../shared/markdown-parallel";
export function safeLink(value: string | null) {
  try {
    const u = new URL(value || "", location.origin);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? value : null;
  } catch (_) {
    return null;
  }
}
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
  let text = read(plainTextMarkdown.Lexer.lexInline(line, plainTextMarkdown.defaults));
  for (let n = 0; n < 3; n++)
    text = text.replace(/(==|__|\*\*|~~|[*_~^`])([^\n]+?)\1/g, "$2");
  return text
    .replace(/\\([\\`*_{}\[\]<>#|~^])/g, "$1")
    .replace(/\s*\|\|\s*/g, " ")
    .replace(/^(?:[ \t]*(?:#{1,6}|-#|>|[-+*]|\d+[.)])[ \t]+)+/, "");
}
export function createNoteParser() {
  const parser = new marked.Marked({ breaks: true });
  parser.use({
    extensions: [
      markedColor,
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
          const link = parseWikiLink(src);
          if (link) return {type: "notebookWiki", ...link};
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
              text: match[1],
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
  parser.use({
      extensions: [
      markedColor,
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

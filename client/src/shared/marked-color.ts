import { Marked, type TokenizerAndRendererExtension } from "marked";
import { readTextColor } from "../../../shared/markdown-color";

export const markedColor: TokenizerAndRendererExtension = {
  name: "textColor",
  level: "inline",
  start: source => source.indexOf("{"),
  tokenizer(source) {
    const match = readTextColor(source);
    if (match) return {type: "textColor", ...match, tokens: this.lexer.inlineTokens(match.text)};
  },
  renderer(token) {
    return '<span style="color:' + token.color + '">' + this.parser.parseInline(token.tokens!) + '</span>';
  },
};

export const plainTextMarkdown = new Marked({extensions: [markedColor]});

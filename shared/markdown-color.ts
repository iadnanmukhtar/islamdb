/// <reference path="./color-name.d.ts" />
import names from "color-name";
import type MarkdownIt from "markdown-it";

const textColorPattern = new RegExp("^(?:#[a-f0-9]{3}(?:[a-f0-9]{3})?|" + Object.keys(names).join("|") + ")$", "i");
export const textColorStyles = {span: {color: [textColorPattern]}};

export function readTextColor(source: string) {
  const match = /^\{([^{}\r\n]+)\}\{([^{}\r\n]+)\}/.exec(source);
  if (!match || !match[1].trim() || !textColorPattern.test(match[2])) return;
  const color = match[2].toLowerCase();
  return {raw: match[0], text: match[1], color};
}

export function installTextColor(md: InstanceType<typeof MarkdownIt>) {
  md.inline.ruler.before("emphasis", "text_color", (state, silent) => {
    if (state.src[state.pos] !== "{") return false;
    const match = readTextColor(state.src.slice(state.pos, state.posMax));
    if (!match) return false;
    if (!silent) {
      state.push("text_color_open", "span", 1).attrSet("style", "color:" + match.color);
      const children: typeof state.tokens = [];
      md.inline.parse(match.text, md, state.env, children);
      for (const child of children) state.tokens.push(child);
      state.push("text_color_close", "span", -1);
    }
    state.pos += match.raw.length;
    return true;
  });
}

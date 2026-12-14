import type MarkdownIt from "markdown-it";
type Token = ReturnType<InstanceType<typeof MarkdownIt>["parse"]>[number];

function direction(text: string) {
  // A standalone honorific can precede an English explanation.
  const letter = text.replace(/[ﷺﷻ]/gu, "").match(/\p{L}/u)?.[0] || text.match(/\p{L}/u)?.[0] || "";
  return /\p{Script_Extensions=Arabic}/u.test(letter) ? "rtl" : "ltr";
}

function visibleText(tokens: Token[]) {
  return tokens.filter(t => ["text", "code_inline", "image"].includes(t.type)).map(t => t.content).join(" ");
}

export function installHistoryMarkdown(md: InstanceType<typeof MarkdownIt>, {inline = true} = {}) {
  md.block.ruler.before("fence", "history-separator", (state, start, end, silent) => {
    if (!state.env?.history || state.sCount[start] - state.blkIndent >= 4) return false;
    const line = (n: number) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trim();
    const value = line(start);
    if (!/^<!--\s*-->$/.test(value) && value !== "%%" && !/^%%.*%%$/.test(value)) return false;
    if (!silent) {
      let next = start + 1;
      if (value === "%%") {
        while (next < end && line(next) !== "%%") next++;
        if (next < end) next++;
      }
      state.line = next;
    }
    return true;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });
  if (inline) {
    const text = md.renderer.rules.text!;
    md.renderer.rules.text = (tokens, i, options, env, renderer) => {
      if (!env?.history) return text(tokens, i, options, env, renderer);
      return md.utils.escapeHtml(tokens[i].content).replace(
        /[\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*/gu,
        '<span class="passage-arabic">$&</span>',
      );
    };
    const link = md.renderer.rules.link_open;
    md.renderer.rules.link_open = (tokens, i, opts, env, renderer) => {
      if (env?.history && !String(tokens[i].attrGet("href") || "").startsWith("#")) {
        tokens[i].attrSet("target", "_blank");
        tokens[i].attrSet("rel", "noopener noreferrer");
      }
      return link ? link(tokens, i, opts, env, renderer) : renderer.renderToken(tokens, i, opts);
    };
  }

  md.core.ruler.after("inline", "history-passage-direction", state => {
    if (!state.env?.history) return;
    const output: Token[] = [];
    const quotes: { start: Token; dir?: string }[] = [];
    for (let i = 0; i < state.tokens.length; i++) {
      const token = state.tokens[i];
      if (token.type === "blockquote_open") quotes.push({ start: token });
      if (token.type === "blockquote_close") quotes.pop();
      if (token.type !== "paragraph_open" || state.tokens[i + 1]?.type !== "inline") {
        output.push(token);
        continue;
      }
      const inline = state.tokens[++i], close = state.tokens[++i];
      const quote = quotes.at(-1);
      const directQuote = quote && token.level === quote.start.level + 1;
      const lines: Token[][] = [[]];
      // Split an authored quote at a change of language, keeping inline markup balanced.
      let depth = 0;
      for (const child of inline.children || []) {
        if (directQuote && !depth && ["softbreak", "hardbreak"].includes(child.type)) lines.push([]);
        else lines.at(-1)!.push(child);
        depth += child.nesting;
      }
      let run: Token[] = [], runDir = direction(visibleText(lines[0]));
      const emit = () => {
        if (directQuote && quote.dir !== runDir) {
          if (quote.dir) {
            output.push(new state.Token("blockquote_close", "blockquote", -1));
            const next = new state.Token("blockquote_open", "blockquote", 1);
            next.level = quote.start.level;
            quote.start = next;
            output.push(next);
          }
          quote.start.attrSet("dir", runDir);
          quote.dir = runDir;
        }
        const p = new state.Token(token.type, token.tag, token.nesting);
        p.hidden = token.hidden;
        p.attrSet("dir", runDir);
        const content = new state.Token("inline", "", 0);
        content.children = run;
        output.push(p, content, close);
      };
      for (const [index, line] of lines.entries()) {
        const dir = direction(visibleText(line));
        if (index && dir !== runDir) { emit(); run = []; runDir = dir; }
        else if (index) run.push(new state.Token("softbreak", "br", 0));
        run.push(...line);
      }
      emit();
    }
    state.tokens = output;
  });
}

import type MarkdownIt from "markdown-it";

export function parallelSeparator(line: string) {
  let fence = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') { i++; continue; }
    if (line[i] === '`') {
      let end = i;
      while (line[end] === '`') end++;
      const length = end - i;
      if (!fence) fence = length; else if (fence === length) fence = 0;
      i = end - 1;
    } else if (!fence && line.slice(i, i + 2) === '||') return i;
  }
  return -1;
}

export function configureParallelRows(md: InstanceType<typeof MarkdownIt>) {
  md.block.ruler.before("table", "notebook_parallel", (state, start, _end, silent) => {
    if (state.env.notebookParallelCell || state.sCount[start] - state.blkIndent >= 4) return false;
    const line = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]);
    const split = parallelSeparator(line);
    if (split < 0) return false;
    if (silent) return true;

    const row = state.push("notebook_parallel_open", "div", 1);
    row.attrSet("class", "notebook-parallel");
    row.attrSet("dir", "ltr");
    row.map = [start, start + 1];
    let heading: string | undefined;
    for (const content of [line.slice(0, split), line.slice(split + 2)]) {
      const cell = state.push("notebook_parallel_cell_open", "div", 1);
      cell.attrSet("class", "notebook-parallel-cell");
      cell.attrSet("dir", "auto");
      const begin = state.tokens.length;
      state.env.notebookParallelCell = true;
      try {
        md.block.parse(content.trim(), md, state.env, state.tokens);
      } finally {
        delete state.env.notebookParallelCell;
      }
      const first = state.tokens[begin];
      if (heading && first && ["paragraph_open", "heading_open"].includes(first.type)) {
        const last = state.tokens[state.tokens.length - 1];
        first.type = "heading_open";
        last.type = "heading_close";
        first.tag = last.tag = heading;
      }
      if (first?.type === "heading_open") heading = first.tag;
      state.push("notebook_parallel_cell_close", "div", -1);
    }
    state.push("notebook_parallel_close", "div", -1);
    state.line = start + 1;
    return true;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });
}

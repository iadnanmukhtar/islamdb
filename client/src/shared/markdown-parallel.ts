import type MarkdownIt from "markdown-it";
import { parallelRow } from "../../../shared/markdown-parallel";
export { parallelSeparator } from "../../../shared/markdown-parallel";

export function configureParallelRows(md: InstanceType<typeof MarkdownIt>) {
  md.block.ruler.before("table", "notebook_parallel", (state, start, _end, silent) =>
    parallelRow(state, start, silent, content => md.block.parse(content, md, state.env, state.tokens)),
    { alt: ["paragraph", "reference", "blockquote", "list"] });
}

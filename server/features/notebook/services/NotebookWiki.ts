import type MarkdownIt from "markdown-it";

import { normalizeNoteTitle as normalizeTitle, parseWikiLink } from "../../../../shared/notebook-links.js";


function install(md: MarkdownIt) {
  md.inline.ruler.before('link', 'notebook_wiki', (state, silent) => {
    if (silent || ("linkLevel" in state && state.linkLevel) || state.src.slice(state.pos, state.pos + 2) !== '[[') return false;
    const link = parseWikiLink(state.src.slice(state.pos));
    if (!link) return false;
    if (state.env.publicBody && !link.citation) {
      state.push('text', '', 0).content = link.label;
      state.pos += link.raw.length;
      return true;
    }
    const open = state.push('link_open', 'a', 1);
    open.attrSet('href', link.href);
    if (!link.citation) open.attrSet('data-notebook-wiki', link.target);
    open.attrSet('title', link.target);
    state.push('text', '', 0).content = link.label;
    state.push('link_close', 'a', -1);
    state.pos += link.raw.length;
    return true;
  });
}
export default { install, normalizeTitle };

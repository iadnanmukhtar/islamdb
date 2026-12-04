import type MarkdownIt from "markdown-it";
import highlightModule from "highlight.js";
import configureNotebookFormatting from "../../../../shared/markdown-formatting.js";

export default function install(markdown: MarkdownIt) {
  markdown.set({ linkify: true, highlight(code, language) {
    const hljs = highlightModule;
    return language && hljs.getLanguage(language)
      ? hljs.highlight(code, { language, ignoreIllegals: true }).value : '';
  } });
  configureNotebookFormatting(markdown);
}

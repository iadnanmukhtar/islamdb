import { configureFootnotes } from "../../shared/markdown-footnotes";
import MarkdownIt from "markdown-it";
import { installHistoryMarkdown } from "./history-markdown";
import { installHistoryVideoPreview } from "./history-video-preview";
import sanitize from "sanitize-html";
import footnote from "markdown-it-footnote";
import { Show } from "solid-js";
import { Markdown } from "../../shared/text";
const md = new MarkdownIt({ breaks: true, html: false }).use(footnote);
installHistoryMarkdown(md);
installHistoryVideoPreview(md);
const rules = md.renderer.rules;
for (const type of ["em_open", "em_close"] as const) {
  rules[type] = (tokens, i, options, env, renderer) => {
    if (env?.preserveLines && tokens[i].markup === "_") return type === "em_open" ? "<i>" : "</i>";
    return renderer.renderToken(tokens, i, options);
  };
}
configureFootnotes(md);
const translationMarkdown = new MarkdownIt({ html: true, breaks: true }).use(footnote);
configureFootnotes(translationMarkdown);
// Split the inline reading text from its endnotes while keeping paired marker IDs.
export function passageFragments(body: string, notes: string, prefix: string) {
  const markup = sanitize(translationMarkdown.render([body, notes].filter(Boolean).join("\n\n"), {prefix}), {
    allowedTags: [...sanitize.defaults.allowedTags, "sup", "sub", "mark"],
    allowedAttributes: { "*": ["lang", "dir", "class", "id"], a: ["href", "title", "aria-label"], li: ["value"], ol: ["start"] },
  });
  const boundary = markup.indexOf('<hr class="footnotes-sep"');
  return { body: boundary < 0 ? markup : markup.slice(0, boundary),
    notes: boundary < 0 ? "" : markup.slice(boundary).replace(/^<hr[^>]*>/, "") };
}
export function PassageText(p: {
  body?: string;
  notes?: string;
  lang: string;
  prefix: string;
  preserveLines?: boolean;
  history?: boolean;
}) {
  const linkedNotes = () => !p.history || /^ {0,3}\[\^[^\]]+\]:/m.test(p.notes || "");
  const source = () => [p.body, linkedNotes() && p.notes].filter(Boolean).join("\n\n");
  const linked = () => /\[\^|\^\[/.test(source());
  const render = (value: string, prefix = p.prefix) => md.render(value, {
    history: p.history,
    preserveLines: p.preserveLines || p.history,
    prefix: prefix.replace(/[^a-zA-Z0-9_-]/g, "-"),
  });
  return (
    <Show when={p.history || linked()} fallback={
      <>
        <Markdown arabic={p.lang === "ar"} bookDescription={p.preserveLines} preserveLines={p.preserveLines} text={p.body} />
        <Markdown arabic={p.lang === "ar"} text={p.notes} />
      </>
    }>
      <div class={"prose " + (p.lang === "ar" ? "arabic" : "")} classList={{ "history-passage-text": p.history }}
        dir={p.lang === "ar" ? "rtl" : "ltr"} lang={p.lang}
        innerHTML={render(source())}
      />
      <Show when={p.history && p.notes && !linkedNotes()}>
        <footer class="prose history-passage-text passage-endnote" lang={p.lang} innerHTML={render(p.notes!, p.prefix + "-note")} />
      </Show>
    </Show>
  );
}

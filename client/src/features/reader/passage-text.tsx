import { installTextColor, textColorStyles } from "../../../../shared/markdown-color.js";
import { installInlineArabic } from "../../../../shared/markdown-inline-arabic";
import { configureFootnotes } from "../../shared/markdown-footnotes";
import MarkdownIt from "markdown-it";
import { installHistoryMarkdown } from "../../../../shared/history-markdown";
import { installHistoryVideoPreview } from "./history-video-preview";
import sanitize from "sanitize-html";
import footnote from "markdown-it-footnote";
import { Show } from "solid-js";
import { FormattedBody } from "../../shared/formatted-body";
import { Markdown } from "../../shared/text";
const md = new MarkdownIt({ breaks: true, html: false }).use(footnote).use(installInlineArabic).use(installTextColor);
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
const translationMarkdown = new MarkdownIt({ html: true, breaks: true }).use(footnote).use(installInlineArabic).use(installTextColor);
configureFootnotes(translationMarkdown);
// Split the inline reading text from its endnotes while keeping paired marker IDs.
export function passageFragments(body: string, notes: string, prefix: string) {
  const markup = sanitize(translationMarkdown.render([body, notes].filter(Boolean).join("\n\n"), {prefix}), {
    allowedTags: [...sanitize.defaults.allowedTags, "sup", "sub", "mark"],
    allowedStyles: textColorStyles,
    allowedAttributes: { span: ["style"], "*": ["lang", "dir", "class", "id"], a: ["href", "title", "aria-label"], li: ["value"], ol: ["start"] },
  });
  const boundary = markup.indexOf('<hr class="footnotes-sep"');
  return { body: boundary < 0 ? markup : markup.slice(0, boundary),
    notes: boundary < 0 ? "" : markup.slice(boundary).replace(/^<hr[^>]*>/, "") };
}
export function PassageField(p: {
  row: Record<string, any>;
  field: string;
  noteField?: string;
  prefix?: string;
  history?: boolean;
  preserveLines?: boolean;
}) {
  return <PassageText
    lang={p.field.endsWith("_en") ? "en" : "ar"}
    prefix={p.prefix ?? `field-${p.row.id}-${p.field}`}
    history={p.history} preserveLines={p.preserveLines}
    body={p.row[p.field]} rendered={p.row.rendered?.[p.field]}
    notes={p.noteField ? p.row[p.noteField] : undefined}
    renderedNote={p.noteField ? p.row.rendered?.[p.noteField] : undefined}
  />;
}

type PassageProps = {
  body?: string;
  notes?: string;
  rendered?: string;
  renderedNote?: string;
  lang: string;
  prefix: string;
  preserveLines?: boolean;
  history?: boolean;
  videoPreviews?: boolean;
};

function SourcePassage(p: PassageProps) {
  const linkedNotes = () => !p.history || /^ {0,3}\[\^[^\]]+\]:/m.test(p.notes || "");
  const source = () => [p.body, linkedNotes() && p.notes].filter(Boolean).join("\n\n");
  const linked = () => /\[\^|\^\[/.test(source());
  const render = (value: string, prefix = p.prefix) => md.render(value, {
    history: p.history,
    videoPreviews: p.videoPreviews,
    preserveLines: p.preserveLines || p.history,
    prefix: prefix.replace(/[^a-zA-Z0-9_-]/g, "-"),
  });
  return (
    <Show when={p.history || linked() || (p.videoPreviews && /https?:\/\//i.test(source()))} fallback={
      <>
        <Markdown arabic={p.lang === "ar"} preserveLines={p.preserveLines} text={p.body} />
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

export function PassageText(p: PassageProps) {
  const classes = () => ["content-markdown", p.lang === "ar" && "arabic", p.history && "history-passage-text"].filter(Boolean).join(" ");
  return <Show when={p.rendered !== undefined || p.renderedNote !== undefined} fallback={<SourcePassage {...p} />}>
    <Show when={p.rendered}>
      <FormattedBody rendered={p.rendered} prefix={p.prefix} lang={p.lang} class={classes()} />
    </Show>
    <Show when={p.renderedNote}>
      <footer class="footnote" lang={p.lang}>
        <FormattedBody rendered={p.renderedNote} prefix={p.prefix + "-note"} lang={p.lang} class={classes()} />
      </footer>
    </Show>
  </Show>;
}

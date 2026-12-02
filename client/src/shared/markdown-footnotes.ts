import type MarkdownIt from "markdown-it";

export function configureFootnotes(md: InstanceType<typeof MarkdownIt>) {
  const rules = md.renderer.rules;
  rules.footnote_anchor_name = (tokens, i, _opts, env) =>
    "-" + env?.prefix + "-" + (Number(tokens[i].meta?.id) + 1);
  rules.footnote_anchor = (tokens, i, options, env, renderer) => {
    const anchor = rules.footnote_anchor_name!(tokens, i, options, env, renderer);
    const repeat = Number(tokens[i].meta?.subId || 0);
    const href = "#fnref" + anchor + (repeat ? ":" + repeat : "");
    return '&nbsp;<a href="' + href + '" class="footnote-backref" aria-label="Return to footnote reference">\u21A9\uFE0E</a>';
  };
  const caption = rules.footnote_caption!,
    open = rules.footnote_open!;
  function easternNumber(s: string) {
    return /^[٠-٩۰-۹]+$/.test(s || "")
      ? s.replace(/[٠-٩۰-۹]/g, (c) =>
          String(c.charCodeAt(0) - (c <= "٩" ? 1632 : 1776)),
        )
      : null;
  }
  rules.footnote_caption = (tokens, i, ...args) =>
    easternNumber(String(tokens[i].meta?.label ?? "")) !== null
      ? "[" + String(tokens[i].meta?.label ?? "") + "]"
      : caption(tokens, i, ...args);
  rules.footnote_open = (tokens, i, ...args) =>
    open(tokens, i, ...args).replace(
      "<li ",
      '<li value="' +
        (easternNumber(String(tokens[i].meta?.label ?? "")) ??
          Number(tokens[i].meta?.id) + 1) +
        '" ',
    );
}

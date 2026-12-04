import type MarkdownIt from "markdown-it";

export function hasInlineArabic(text: string) {
  return /\p{Script=Arabic}/u.test(text);
}

// Keep Latin text and punctuation in the surrounding font in mixed-script spans.
export function inlineArabicHtml(text: string, escape: (text: string) => string) {
  return escape(text).replace(
    /[\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*/gu,
    '<span class="markdown-inline-arabic" lang="ar" dir="rtl">$&</span>',
  );
}

export function installInlineArabic(md: InstanceType<typeof MarkdownIt>) {
  const code = md.renderer.rules.code_inline!;
  md.renderer.rules.code_inline = (tokens, i, options, env, renderer) =>
    hasInlineArabic(tokens[i].content)
      ? inlineArabicHtml(tokens[i].content, md.utils.escapeHtml)
      : code(tokens, i, options, env, renderer);
}

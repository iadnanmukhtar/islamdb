import type MarkdownIt from "markdown-it";

export function isNamedFootnote(label?: string): boolean {
  return !!label && !/^[0-9٠-٩۰-۹]+$/.test(label);
}

// Keep the plugin's unique IDs and backlinks. Only the human-readable labels
// differ, and named entries do not consume a number in the numeric sequence.
export function namedNotebookFootnotes(md: InstanceType<typeof MarkdownIt>) {
  const rules = md.renderer.rules;
  const caption = rules.footnote_caption!;
  const open = rules.footnote_open!;
  const ordinals = new WeakMap<object, number[]>();
  function numberFor(list: {label?: string}[], id: number) {
    let numbers = ordinals.get(list);
    if (!numbers) {
      let n = 0;
      numbers = list.map(entry => isNamedFootnote(entry.label) ? 0 : ++n);
      ordinals.set(list, numbers);
    }
    return numbers[id];
  }
  rules.footnote_caption = (tokens, i, options, env, renderer) => {
    const label = String(tokens[i].meta?.label ?? "");
    const id = Number(tokens[i].meta?.id);
    if (isNamedFootnote(label)) return "[" + md.utils.escapeHtml(label) + "]";
    return caption(tokens, i, options, env, renderer).replace(/^\[\d+/, "[" + numberFor((env?.footnotes as {list: {label?: string}[]}).list, id));
  };
  rules.footnote_open = (tokens, i, options, env, renderer) => {
    const label = String(tokens[i].meta?.label ?? "");
    const id = Number(tokens[i].meta?.id);
    const tag = open(tokens, i, options, env, renderer);
    if (isNamedFootnote(label)) return tag + '<span class="notebook-footnote-name">[' + md.utils.escapeHtml(label) + ']</span> ';
    return /^[٠-٩۰-۹]+$/.test(label || "") ? tag : tag.replace(/ value="\d+"/, ' value="' + numberFor((env?.footnotes as {list: {label?: string}[]}).list, id) + '"');
  };
}

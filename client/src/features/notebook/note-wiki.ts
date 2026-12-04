// Adapted from HadithDB notebook-wiki for a mounted note editor.
export function wikiContext(text: string, cursor: number) {
  const match = /\[\[([^\[\]|\r\n]*)$/.exec(text.slice(0, cursor));
  if (!match || [...match[1].trim()].length < 2 || match[1].length > 500)
    return null;
  const start = cursor - match[0].length;
  // Escaped wiki syntax is literal Markdown.
  const escapes = /\\*$/.exec(text.slice(0, start))![0].length;
  return escapes % 2 ? null : { start, query: match[1].trim(), cursor };
}
export function wikiReplacement(text: string, ctx: NonNullable<ReturnType<typeof wikiContext>>, title: string) {
  const tail = /^([^\[\]\r\n]*)\]\]/.exec(text.slice(ctx.cursor));
  const alias = tail?.[1].includes("|")
    ? tail[1].slice(tail[1].indexOf("|"))
    : "";
  return {
    text: `[[${title}${alias}]]`,
    start: ctx.start,
    end: ctx.cursor + (tail ? tail[0].length : 0),
  };
}

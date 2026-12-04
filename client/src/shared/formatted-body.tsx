import { Show, type JSX } from "solid-js";
import { html } from "./text";

// Published articles and private notes use the same ContentMarkdown HTML.
// Only private notes expose the wiki-link and reference-expansion controls.
export function FormattedBody(p: {
  rendered?: string; prefix?: string; lang?: string; class?: string; privateNote?: boolean; ref?: (el: HTMLDivElement) => void; children?: JSX.Element;
}) {
  const className = () => ["prose notebook-markdown community-reading-body", p.class].filter(Boolean).join(" ");
  return <Show when={p.rendered} fallback={<div class={className()} lang={p.lang} dir={p.lang === "ar" ? "rtl" : "auto"} ref={p.ref}>{p.children}</div>}>
    <div ref={p.ref} class={className()} lang={p.lang} dir={p.lang === "ar" ? "rtl" : "auto"} innerHTML={html(p.rendered!, true, p.privateNote, true, p.prefix)} />
  </Show>;
}

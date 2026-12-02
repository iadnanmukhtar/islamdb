import { Show, type JSX } from "solid-js";
import { html } from "./text";

// Published articles and private notes use the same ContentMarkdown HTML.
// Only private notes expose the wiki-link and reference-expansion controls.
export function FormattedBody(p: {
  rendered?: string; privateNote?: boolean; ref?: (el: HTMLDivElement) => void; children?: JSX.Element;
}) {
  const className = "prose notebook-markdown community-reading-body";
  return <Show when={p.rendered} fallback={<div class={className} dir="auto" ref={p.ref}>{p.children}</div>}>
    <div ref={p.ref} class={className} dir="auto" innerHTML={html(p.rendered!, true, p.privateNote, true)} />
  </Show>;
}

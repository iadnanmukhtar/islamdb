import MarkdownIt from "markdown-it";
import { installHistoryMarkdown } from "./history-markdown";
import { installHistoryVideoPreview } from "./history-video-preview";
import sanitize from "sanitize-html";
import footnote from "markdown-it-footnote";
import { createSignal, Show, onCleanup, createEffect } from "solid-js";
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
const translationMarkdown = new MarkdownIt({ html: true, breaks: true }).use(footnote);
for (const key of ["footnote_anchor_name", "footnote_anchor", "footnote_caption", "footnote_open"])
  translationMarkdown.renderer.rules[key] = rules[key];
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
  const [tip, setTip] = createSignal<HTMLElement>();
  let anchor: HTMLAnchorElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooltipId = () => p.prefix + "-preview";
  function hide() {
    clearTimeout(timer);
    anchor?.removeAttribute("aria-describedby");
    anchor = undefined;
    setTip(undefined);
  }
  function scheduleHide() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!p.history || document.activeElement !== anchor) hide();
    }, 150);
  }
  function preview(e: Event) {
    const link = (e.target as Element).closest<HTMLAnchorElement>(".footnote-ref a");
    if (!link) return;
    const note = document.getElementById(link.hash.slice(1));
    if (!note) return;
    hide();
    anchor = link;
    const copy = note.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".footnote-backref").forEach(el => el.remove());
    copy.querySelectorAll("[id]").forEach(el => el.removeAttribute("id"));
    link.setAttribute("aria-describedby", tooltipId());
    setTip(copy);
  }
  function position(el: HTMLElement) {
    if (!anchor || !el.isConnected) return;
    const r = anchor.getBoundingClientRect();
    const left = Math.min(innerWidth - el.offsetWidth - 8, r.left + (r.width - el.offsetWidth) / 2);
    const above = r.top - el.offsetHeight - 8;
    el.style.left = Math.max(8, left) + "px";
    el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, above >= 8 ? above : r.bottom + 8)) + "px";
  }
  createEffect(() => {
    if (!tip()) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    const scroll = () => {
      // Keyboard focus may scroll a distant marker into view after its focus event.
      if (p.history && anchor && document.activeElement === anchor) {
        const bounds = anchor.getBoundingClientRect();
        const popup = document.getElementById(tooltipId());
        if (popup && bounds.bottom > 0 && bounds.top < innerHeight) return position(popup);
      }
      hide();
    };
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", key);
    onCleanup(() => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", key);
    });
  });
  onCleanup(() => clearTimeout(timer));
  return (
    <Show when={p.history || linked()} fallback={
      <>
        <Markdown arabic={p.lang === "ar"} bookDescription={p.preserveLines} preserveLines={p.preserveLines} text={p.body} />
        <Markdown arabic={p.lang === "ar"} text={p.notes} />
      </>
    }>
      <div class={"prose " + (p.lang === "ar" ? "arabic" : "")} classList={{ "history-passage-text": p.history }}
        dir={p.lang === "ar" ? "rtl" : "ltr"} lang={p.lang}
        onMouseOver={preview} onFocusIn={preview} onMouseOut={scheduleHide} onFocusOut={scheduleHide}
        on:click={e => {
          if ((e.target as Element).closest(".footnote-ref a,.footnote-backref")) {
            hide();
            e.stopPropagation();
          }
        }}
        innerHTML={render(source())}
      />
      <Show when={p.history && p.notes && !linkedNotes()}>
        <footer class="prose history-passage-text passage-endnote" lang={p.lang} innerHTML={render(p.notes!, p.prefix + "-note")} />
      </Show>
      <Show when={tip()}>{note =>
        <aside class="passage-footnote-preview" classList={{ "history-note-preview": p.history }}
          role="tooltip" lang={p.lang} dir={note().querySelector("[dir]")?.getAttribute("dir") === "rtl" || p.lang === "ar" ? "rtl" : "ltr"}
          id={tooltipId()} onMouseEnter={() => clearTimeout(timer)} onMouseLeave={scheduleHide}
          onFocusIn={() => clearTimeout(timer)} onFocusOut={scheduleHide}
          ref={el => queueMicrotask(() => position(el))} innerHTML={note().innerHTML}
        />
      }</Show>
    </Show>
  );
}

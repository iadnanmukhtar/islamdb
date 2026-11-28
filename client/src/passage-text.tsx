import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import { createSignal, Show, onCleanup, createEffect } from "solid-js";
import { Markdown } from "./text";
const md = new MarkdownIt({ breaks: true, html: false }).use(footnote);
const rules = md.renderer.rules;
rules.footnote_anchor_name = (tokens, i, _opts, env) =>
  "-" + env?.prefix + "-" + (Number(tokens[i].meta?.id) + 1);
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
export function PassageText(p: {
  body?: string;
  notes?: string;
  lang: string;
  prefix: string;
}) {
  const source = () => [p.body, p.notes].filter(Boolean).join("\n\n"),
    linked = () => /\[\^|\^\[/.test(source());
  const [tip, setTip] = createSignal<{ text: string; x: number; y: number }>();

  const hide = () => setTip(undefined);
  function preview(e: Event) {
    const a = (e.target as Element).closest<HTMLAnchorElement>(
      ".footnote-ref a",
    );
    if (!a) return;
    const li = document.getElementById(a.hash.slice(1));
    if (!li) return;
    const copy = li.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".footnote-backref").forEach((el) => el.remove());
    const rect = a.getBoundingClientRect();
    setTip({
      text: copy.textContent || "",
      x: Math.max(
        8,
        Math.min(rect.left, innerWidth - Math.min(360, innerWidth - 16) - 8),
      ),
      y: Math.max(8, Math.min(innerHeight - 160, rect.bottom + 6)),
    });
  }
  createEffect(() => {
    if (!tip()) return;
    const scroll = () => {
      if (
        !document.querySelector(".footnote-ref a:hover,.footnote-ref a:focus")
      )
        hide();
    };

    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("keydown", key);
    onCleanup(() => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("keydown", key);
    });
  });
  return (
    <Show
      when={linked()}
      fallback={
        <>
          <Markdown arabic={p.lang === "ar"} text={p.body} />
          <Markdown arabic={p.lang === "ar"} text={p.notes} />
        </>
      }
    >
      <div
        on:click={(e) => {
          if (
            (e.target as Element).closest(".footnote-ref a,.footnote-backref")
          )
            e.stopPropagation();
        }}
        class={"prose " + (p.lang === "ar" ? "arabic" : "")}
        dir={p.lang === "ar" ? "rtl" : "ltr"}
        lang={p.lang}
        onMouseOver={preview}
        onFocusIn={preview}
        onMouseOut={hide}
        onFocusOut={hide}
        innerHTML={md.render(source(), {
          prefix: p.prefix.replace(/[^a-zA-Z0-9_-]/g, "-"),
        })}
      />
      <Show when={tip()}>
        {(t) => (
          <aside
            class="note-preview"
            role="tooltip"
            dir="auto"
            style={{ left: t().x + "px", top: t().y + "px" }}
          >
            {t().text}
          </aside>
        )}
      </Show>
    </Show>
  );
}

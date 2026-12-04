import {
  createMemo,
  createSignal,
  createUniqueId,
  For,
  onCleanup,
  Show,
} from "solid-js";
import type { Row } from "../../shared/data";
import { script } from "../settings/reader-settings";
import { portableAyah } from "./quran-selection-copy";
import { digits } from "./quran-surah-heading";
import { ayahNumber } from "./quran-study-data";

export function verseEnding(verse: Row) {
  return (
    (script() === "body_warsh" && verse.body_warsh ? "" : "۝") +
    digits(ayahNumber(verse.num))
  );
}

export const verseField = (verse:Row) => verse[script()] ? script() : "body";

export function ArabicVerse(p: {
  verse: Row;
  words?: Row[];
  marker?: boolean;
}) {
  const field = () => verseField(p.verse);
  const tokens = createMemo(() => {
    let body: string = p.verse[field()] || "";
    if (field() === "body_indopak")
      body = body.replace(/\s+(?:۝\S*|\S*[\uE000-\uF8FF]\S*)\s*$/u, "");
    const words = (p.words || []).flatMap((word) =>
      word.text
        .trim()
        .split(/\s+/)
        .map(() => word),
    );
    let index = 0;
    return body.split(/(\s+)/).map((text) => ({
      text,
      meaning: /\p{Letter}/u.test(text)
        ? words[index++]?.meaning_en
        : undefined,
    }));
  });
  const { preview, hide, Tooltip } = createWordTranslation();
  return (
    <span data-script={field()}>
      <span data-quran-copy={portableAyah(p.verse)}><For each={tokens()}>
        {(token) => (
          <Show when={token.meaning} fallback={token.text}>
            {(meaning) => (
              <span
                class="quran-corpus-word"
                tabIndex={0}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "touch")
                    preview(e.currentTarget, meaning());
                }}
                onPointerLeave={hide}
                onFocus={(e) => preview(e.currentTarget, meaning())}
                onBlur={hide}
                onClick={(e) => {
                  if (!e.currentTarget.closest("a"))
                    preview(e.currentTarget, meaning(), 0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    hide();
                    e.stopPropagation();
                  }
                }}
              >
                {token.text}
              </span>
            )}
          </Show>
        )}
      </For></span>
      <Show when={p.marker}>
        {" "}
        <span class="quran-study-ending">{verseEnding(p.verse)}</span>
      </Show>
      <Tooltip />
    </span>
  );
}

export function createWordTranslation() {
  const id = createUniqueId();
  const [tip, setTip] = createSignal<{
    target: HTMLElement;
    meaning: string;
  }>();
  let timer: ReturnType<typeof setTimeout>;
  function hide() {
    clearTimeout(timer);
    setTip(undefined);
  }
  function preview(target: HTMLElement, meaning: string, delay = 750) {
    hide();
    timer = setTimeout(() => setTip({ target, meaning }), delay);
  }
  onCleanup(() => clearTimeout(timer));
  const Tooltip = () => (
    <Show when={tip()} keyed>
      {(active) => {
        const close = () => hide();
        window.addEventListener("scroll", close, true);
        window.addEventListener("resize", close);
        active.target.setAttribute("aria-describedby", id);
        onCleanup(() => {
          active.target.removeAttribute("aria-describedby");
          window.removeEventListener("scroll", close, true);
          window.removeEventListener("resize", close);
        });
        return (
          <span
            id={id}
            role="tooltip"
            popover="manual"
            lang="en"
            dir="ltr"
            class="quran-word-translation"
            ref={(el) =>
              queueMicrotask(() => {
                if (!el.isConnected) return;
                el.showPopover();
                const r = active.target.getBoundingClientRect();
                el.style.left =
                  Math.max(
                    8,
                    Math.min(
                      innerWidth - el.offsetWidth - 8,
                      r.left + (r.width - el.offsetWidth) / 2,
                    ),
                  ) + "px";
                el.style.top =
                  (r.top > el.offsetHeight + 8
                    ? r.top - el.offsetHeight - 8
                    : r.bottom + 8) + "px";
              })
            }
          >
            {active.meaning}
          </span>
        );
      }}
    </Show>
  );
  return { preview, hide, Tooltip, target: () => tip()?.target };
}

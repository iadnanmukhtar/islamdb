import { Portal } from "solid-js/web";
import {
  dictionaryKey,
  dictionaryPath,
} from "../../../../shared/dictionary-key";
import {
  verseHighlights,
  verseTokens,
  versePositions,
} from "../../../../shared/dictionary-verse";
import { Icon } from "../../shared/icon";
import {
  lazy,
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
import {
  verseScriptBody,
  verseScriptEnding,
} from "../../../../shared/verse-script";
import { ayahNumber } from "./quran-study-data";

const DictionaryModal = lazy(async () => ({
  default: (await import("./dictionary")).DictionaryModal,
}));

const translationGap = 8;

export function verseEnding(verse: Row) {
  return verseScriptEnding(ayahNumber(verse.num), verseField(verse));
}

export const verseField = (verse: Row) => (verse[script()] ? script() : "body");

export function ArabicVerse(p: {
  verse: Row;
  words?: Row[];
  marker?: boolean;
  highlights?: boolean[];
}) {
  const field = () => verseField(p.verse);
  const tokens = createMemo(() => {
    const body = verseScriptBody(p.verse[field()] || "", field());
    const corpus = (p.words || []).flatMap((word) => {
      const parts = word.text.trim().split(/\s+/);
      return parts.map((part: string) =>
        parts.length > 1 && dictionaryKey(part) === "ما"
          ? {
              ...word,
              text: part,
              dictionary_word: "ما",
              dictionary_url: dictionaryPath("ما") + "/relative-pronoun",
              meaning_en: "what",
            }
          : word,
      );
    });
    const words = versePositions(
      p.verse.num,
      field(),
      corpus,
      (left, right) => {
        // Warsh reads وأن at 40:26, without the preceding أو.
        if (p.verse.num === "40:26") return right;
        if (left === right || left.meaning_en === right.meaning_en) return left;
        return {
          ...left,
          meaning_en: [left.meaning_en, right.meaning_en]
            .filter(Boolean)
            .join(" "),
        };
      },
    );
    const highlights =
      p.highlights && verseHighlights(p.verse.num, field(), p.highlights);
    let index = 0;
    return verseTokens(p.verse.num, body).map((text) => {
      const position = /\p{Letter}/u.test(text) ? index++ : -1;
      return { text, word: words[position], highlight: highlights?.[position] };
    });
  });
  const { preview, hide, leave, open, Tooltip } = createWordTranslation();
  return (
    <span data-script={field()}>
      <span data-quran-copy={portableAyah(p.verse)}>
        <For each={tokens()}>
          {(token) => (
            <Show
              when={token.word?.meaning_en}
              fallback={
                token.highlight ? <mark>{token.text}</mark> : token.text
              }
            >
              {(meaning) => (
                <span
                  class="quran-corpus-word"
                  data-dictionary-path={token.word?.dictionary_url}
                  data-dictionary-word={
                    token.word?.dictionary_word || token.word?.text
                  }
                  tabIndex={0}
                  onPointerEnter={(e) => {
                    if (e.pointerType !== "touch")
                      preview(e.currentTarget, meaning());
                  }}
                  onPointerLeave={leave}
                  onFocus={(e) => preview(e.currentTarget, meaning())}
                  onBlur={leave}
                  onClick={(e) => {
                    if (!e.currentTarget.closest("a"))
                      preview(e.currentTarget, meaning(), 0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      open(e.currentTarget);
                    } else if (e.key === "Escape") {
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
        </For>
      </span>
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
  const [lookup, setLookup] = createSignal("");
  let origin: HTMLElement | undefined;
  function closeLookup() {
    // The popup button has gone away. Return to its word without showing
    // the translation again in response to the focus event.
    if (origin?.isConnected) origin.focus({ preventScroll: true });
    origin = undefined;
    setLookup("");
  }
  function open(target: HTMLElement) {
    origin = target;
    setLookup(
      target.dataset.dictionaryPath ||
        dictionaryPath(
          target.dataset.dictionaryWord || target.textContent?.trim() || "",
        ),
    );
    hide();
  }
  function leave() {
    clearTimeout(timer);
    timer = setTimeout(hide, 280);
  }
  let timer: ReturnType<typeof setTimeout>;
  function hide() {
    clearTimeout(timer);
    setTip(undefined);
  }
  function preview(target: HTMLElement, meaning: string, delay = 750) {
    clearTimeout(timer);
    if (lookup() || target === tip()?.target) return;
    // A diagonal move to the info icon may cross an adjacent word. Keep
    // the current popup clickable until the next hover actually settles.
    timer = setTimeout(() => setTip({ target, meaning }), delay);
  }
  onCleanup(() => clearTimeout(timer));
  const Tooltip = () => (
    <>
      <Show when={lookup()}>
        {(word) => <DictionaryModal path={word()} close={closeLookup} />}
      </Show>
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
            <Portal
              mount={active.target.closest("dialog[open]") ?? document.body}
            >
              <button
                id={id}
                type="button"
                title="View word details"
                aria-label={`Look up word: ${active.meaning}`}
                aria-haspopup="dialog"
                onClick={(e) => {
                  e.stopPropagation();
                  open(active.target);
                }}
                onPointerEnter={() => clearTimeout(timer)}
                onPointerLeave={leave}
                onFocusIn={() => clearTimeout(timer)}
                onFocusOut={leave}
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
                    const above = r.top > el.offsetHeight + translationGap;
                    el.dataset.placement = above ? "above" : "below";
                    el.style.setProperty("--word-gap", translationGap + "px");
                    el.style.top =
                      (above
                        ? r.top - el.offsetHeight - translationGap
                        : r.bottom + translationGap) + "px";
                  })
                }
              >
                <span>{active.meaning}</span>
                <Icon name="info-circle" />
              </button>
            </Portal>
          );
        }}
      </Show>
    </>
  );
  return { preview, hide, leave, open, Tooltip, target: () => tip()?.target };
}

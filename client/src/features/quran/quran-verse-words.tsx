import { useFlags, FlagIcon, toggleFlag } from "./quran-flags";
import type { ReadingRule } from "../../../../shared/riwayah-words";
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
  type JSX,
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

export function verseEnding(verse: Row, field = verseField(verse)) {
  return verseScriptEnding(ayahNumber(verse.num), field);
}

export const verseField = (verse: Row, selected = script()) => (verse[selected] ? selected : "body");

export function ArabicVerse(p: {
  verse: Row;
  words?: Row[];
  field?: string;
  marker?: boolean;
  highlights?: boolean[];
}) {
  const field = () => verseField(p.verse, p.field);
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
  return (
    <span data-script={field()}>
      <span data-quran-copy={portableAyah(p.verse)}>
        <VerseTokens reference={p.verse.num} tokens={tokens()} />
      </span>
      <Show when={p.marker}>
        {" "}
        <span class="quran-study-ending">{verseEnding(p.verse, field())}</span>
      </Show>
    </span>
  );
}

export function RuleLines(p: { rule: ReadingRule }) {
  return <span class="riwayah-lines">
    <For each={p.rule.lines}>{line => <>
      <span lang="ar" dir="rtl">{line.ar}</span>
      <Show when={line.en}>{en => <span lang="en" dir="ltr">{en()}</span>}</Show>
    </>}</For>
    <Show when={p.rule.fallback}>{value => <>
      <Show when={!p.rule.lines.length}>
        <span lang="ar" dir="rtl">{p.rule.same ? "نَفْسُ الرَّسْمِ عِنْدَ حَفْصٍ" : "اخْتِلَافٌ فِي الْكِتَابَةِ عَنْ حَفْصٍ"}</span>
      </Show>
      <span dir="auto">Comparison · {value()}</span>
    </>}</Show>
  </span>;
}

export function VerseTokens(p: { reference: string; tokens: { text: JSX.Element; word?: Row; rule?: ReadingRule; selectRule?: () => void; highlight?: boolean }[] }) {
  const { flagged, preview, hide, leave, open, Tooltip } = createWordTranslation();
  return (
    <>
      <For each={p.tokens}>
        {(token) => (
          <Show
            when={token.word?.meaning_en || token.rule?.name}
            fallback={
              token.highlight ? <mark>{token.text}</mark> : token.text
            }
          >
            <span
              class="quran-corpus-word"
              data-flag-ref={token.word?.word && p.reference + ":" + token.word.word}
              data-flagged={token.word?.word && flagged(p.reference + ":" + token.word.word) || undefined}
              data-dictionary-ref={p.reference}
              data-dictionary-path={token.word?.dictionary_url}
              data-dictionary-word={
                token.word?.dictionary_word || token.word?.text
              }
              role={token.selectRule ? "button" : undefined}
              tabIndex={0}
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch")
                  preview(e.currentTarget, token.word?.meaning_en || "", undefined, token.rule);
              }}
              onPointerLeave={leave}
              onFocus={(e) => preview(e.currentTarget, token.word?.meaning_en || "", undefined, token.rule)}
              onBlur={leave}
              onClick={(e) => {
                if (e.currentTarget.closest("a")) return;
                token.selectRule?.();
                preview(e.currentTarget, token.word?.meaning_en || "", 0, token.rule);
              }}
              onKeyDown={(e) => {
                if (token.selectRule && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  e.currentTarget.click();
                } else if (e.key === "Enter") {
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
          </Show>
        )}
      </For>
      <Tooltip />
    </>
  );
}

export function createWordTranslation() {
  const id = createUniqueId();
  const flagged = useFlags();
  const [tip, setTip] = createSignal<{
    target: HTMLElement;
    meaning: string;
    rule?: ReadingRule;
  }>();
  const [lookup, setLookup] = createSignal("");
  let origin: HTMLElement | undefined;
  function closeLookup() {
    // Solid reconciles the inline words when the portal disappears. Restore
    // focus after that move, without reopening the translation on focus.
    const target = origin;
    setLookup("");
    queueMicrotask(() => {
      if (origin !== target || lookup()) return;
      if (target?.isConnected) target.focus({ preventScroll: true });
      origin = undefined;
    });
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
  function preview(target: HTMLElement, meaning: string, delay = 750, rule?: ReadingRule) {
    clearTimeout(timer);
    if (lookup() || target === origin || target === tip()?.target) return;
    // A diagonal move to the info icon may cross an adjacent word. Keep
    // the current popup clickable until the next hover actually settles.
    timer = setTimeout(() => setTip({ target, meaning, rule }), delay);
  }
  onCleanup(() => clearTimeout(timer));
  const Tooltip = () => (
    <>
      <Show when={lookup()}>
        {(word) => <DictionaryModal reference={origin?.dataset.dictionaryRef} path={word()} close={closeLookup} />}
      </Show>
      <Show when={tip()} keyed>
        {(active) => {
          const reference = active.target.dataset.flagRef;
          const label = () => flagged(reference) ? "Unflag word" : "Flag word";
          const close = (event: Event) => {
            if (event.target instanceof Element && event.target.closest(".quran-word-translation")) return;
            hide();
          };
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
              <div
                id={id}
                title={active.rule ? undefined : "View word details"}
                onClick={e => e.stopPropagation()}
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
                    const above = r.top > el.offsetHeight + translationGap ||
                      (active.rule && r.bottom + translationGap + el.offsetHeight > innerHeight && r.top > innerHeight - r.bottom);
                    el.dataset.placement = above ? "above" : "below";
                    el.style.setProperty("--word-gap", translationGap + "px");
                    el.style.top =
                      Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, above
                        ? r.top - el.offsetHeight - translationGap
                        : r.bottom + translationGap)) + "px";
                  })
                }
              >
                <button type="button" aria-haspopup="dialog"
                  aria-label={`Look up word: ${active.meaning || active.target.textContent}`}
                  onClick={() => open(active.target)}>
                  <Show when={active.rule} fallback={<><span>{active.meaning || "Word details"}</span><Icon name="info-circle" /></>}>
                    {rule => <span class="riwayah-tip">
                      <span>{active.meaning || active.target.textContent}<Icon name="info-circle" /></span>
                      <strong>{rule().name}</strong>
                      <RuleLines rule={rule()} />
                    </span>}
                  </Show>
                </button>
                <Show when={reference}>
                  {ref => <button type="button" class="quran-word-flag" tabIndex={-1}
                    aria-label={label()} title={label()} aria-pressed={flagged(ref())}
                    onClick={() => toggleFlag(ref())}>
                    <FlagIcon active={flagged(ref())} />
                  </button>}
                </Show>
              </div>
            </Portal>
          );
        }}
      </Show>
    </>
  );
  return { flagged, preview, hide, leave, open, Tooltip, target: () => tip()?.target };
}

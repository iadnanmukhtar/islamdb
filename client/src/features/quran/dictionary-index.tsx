import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import {
  dictionaryAlphabet,
  dictionaryInitial,
  dictionaryPath,
} from "../../../../shared/dictionary-key";
import { readerHref } from "../../shared/reader-link";
import { positionHeadingMenu } from "../reader/book-heading-menu";
import { DictionaryPages } from "./dictionary-pages";

export function DictionaryWordLink(p: {
  word: string;
  headword: string;
  gloss: string;
  part?: string;
  path?: string;
  onOpen?: (event: MouseEvent) => void;
}) {
  return (
    <a
      class="dictionary-result"
      dir="ltr"
      href={readerHref(p.path || dictionaryPath(p.word))}
      onClick={p.onOpen}
    >
      <span lang="en">{p.gloss}</span>
      <Show when={p.part}>
        <span class="dictionary-pos">{p.part}</span>
      </Show>
      <span lang="ar" dir="rtl">
        {p.headword}
      </span>
    </a>
  );
}

const letters = Array.from(dictionaryAlphabet);

export function DictionaryIndex() {
  const [first, setFirst] = createSignal(letters[0]);
  const [active, setActive] = createSignal(first());
  let menu!: HTMLElement;
  let grid!: HTMLDivElement;
  onMount(() => {
    const saved = history.state?.dictionaryLetter;
    if (letters.includes(saved)) jump(saved);
    const headings = grid.getElementsByTagName("h2");
    function update() {
      if (!grid.offsetWidth) return;
      const edge = menu.getBoundingClientRect().bottom;
      let current = first();
      for (const heading of headings) {
        const rect = heading.getBoundingClientRect();
        if (rect.top > edge + rect.height) break;
        current = heading.textContent || current;
      }
      setActive(current);
    }
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    onCleanup(() => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    });
  });
  function jump(letter: string) {
    setActive(letter);
    setFirst(letter);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <>
      <nav
        ref={(el) => {
          menu = el;
          positionHeadingMenu(el);
        }}
        class="dictionary-alphabet"
        aria-label="Browse by letter"
        dir="rtl"
      >
        <For each={letters}>
          {(letter) => (
            <button
              type="button"
              lang="ar"
              aria-current={active() === letter ? "location" : undefined}
              onClick={() => jump(letter)}
            >
              {letter}
            </button>
          )}
        </For>
      </nav>
      <div ref={grid} class="dictionary-grid" dir="rtl">
        <Show when={first()} keyed>
          {(letter) => (
            <DictionaryPages
              path={
                "/reader/quran/dictionary?letter=" + encodeURIComponent(letter)
              }
              label="words"
            >
              {(row) => (
                <>
                  <Show when={row.initial}>
                    <h2 lang="ar">{row.initial}</h2>
                  </Show>
                  <DictionaryWordLink
                    word={row.word}
                    headword={row.headword}
                    gloss={row.gloss}
                    part={row.part}
                    path={row.path}
                    onOpen={() =>
                      history.replaceState(
                        {
                          ...history.state,
                          dictionaryLetter: dictionaryInitial(row.word),
                        },
                        "",
                      )
                    }
                  />
                </>
              )}
            </DictionaryPages>
          )}
        </Show>
      </div>
    </>
  );
}

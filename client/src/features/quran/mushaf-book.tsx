import { FeedbackMessage } from "../../shared/feedback-message";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  Suspense,
} from "solid-js";
import type { createLocationBookmarks } from "../account/location-bookmark";
import { json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { loadDrawerNavigation } from "./quran-navigation-data";
import { MushafPage } from "./mushaf-practice";
import { QuranAudioDock, useQuranAudio } from "./quran-study-audio";

export function MushafBook(p: {
  entry: number;
  entryRef?: string;
  close: (page: number, reference?: string) => void;
  onPage: (page: number) => void;
  onSheet: (sheet?: Row) => void;
  bookmark: ReturnType<typeof createLocationBookmarks>;
}) {
  const audio = useQuranAudio();
  const [page, setPage] = createSignal(p.entry),
    [preview, setPreview] = createSignal(p.entry);
  const [reference, setReference] = createSignal(p.entryRef);
  createEffect(() => p.onPage(page()));
  const first = () => (page() % 2 ? page() : page() - 1);
  const [navigation] = createResource(loadDrawerNavigation);
  const [spread, { refetch }] = createResource(first, async (start) => {
    try {
      return {
        pages: (await json(
          "/reader/quran/page-batch/" + start + "," + (start + 1),
        )) as Row[],
        error: "",
      };
    } catch {
      return { pages: [], error: "Couldn’t load the spread." };
    }
  });
  createEffect(() => p.onSheet(spread()?.pages.find(sheet => Number(sheet.page) === page())));
  onCleanup(() => p.onSheet(undefined));
  // Compare completed spreads so rapid navigation turns from the page on screen.
  const displayed = createMemo((previous: { first: number; direction: number }) => {
    const start = Number(spread.latest?.pages[0]?.page);
    if (!start || start === previous.first) return previous;
    return { first: start, direction: previous.first ? Math.sign(start - previous.first) : 0 };
  }, { first: 0, direction: 0 });
  const spreadWords = createMemo(() => spread.latest?.pages.flatMap(row => row.words) ?? []);
  const [match, setMatch] = createSignal<{ page: number; ref: string }>();
  const [continueAt, setContinueAt] = createSignal(0);
  function nextAudio() {
    if (first() >= 603) return;
    const n = first() + 2;
    select(n);
    setContinueAt(n);
  }
  createEffect(() => {
    const n = continueAt();
    if (!n || spread.loading) return;
    const leaves = spread()?.pages;
    if (!leaves || leaves[0]?.page !== n) return;
    setContinueAt(0);
    const from = leaves[0].words[0],
      to = leaves[1].words.at(-1);
    void audio.start(
      from.surah + ":" + from.ayah,
      to.surah + ":" + to.ayah,
      nextAudio,
    );
  });
  createEffect(() => {
    const key = audio.currentRef();
    if (!key || spread.loading) return;
    const leaf = spread()?.pages.find((row) =>
      row.words.some((w: Row) => w.surah + ":" + w.ayah === key),
    );
    if (leaf) {
      setReference(key);
      setPage(leaf.page);
      setPreview(leaf.page);
    }
  });
  const label = () => {
    const juz = navigation()
      ?.juz.filter((j) => Number(j.startPage) <= preview())
      .at(-1);
    return "Page " + preview() + (juz ? " · Juz " + juz.num : "");
  };
  let dialog!: HTMLDialogElement,
    owned = false,
    disposed = false;
  function select(n: number, ref?: string) {
    if (n < 1 || n > 604) return;
    if (n !== first() && n !== first() + 1) {
      audio.stop();
      setContinueAt(0);
    }
    if (ref || n !== page()) setReference(ref);
    setMatch(undefined);
    setPage(n);
    setPreview(n);
  }
  const turn = (delta: number) => select(first() + delta);
  onMount(() => {
    const showDialog = () => {
      if (!disposed && dialog.isConnected && !dialog.open) dialog.showModal();
    };
    const rail = document.querySelector<HTMLElement>("#quran-navigation-rail");
    const home = document.createComment("Quran navigation");
    if (rail) {
      rail.before(home);
      dialog.append(rail);
    }
    async function jump(e: MouseEvent) {
      const link = (e.target as Element).closest<HTMLAnchorElement>(
        "a.quran-navigation-item",
      );
      if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const params = new URL(link.href).searchParams;
      const ref = params.get("ref");
      const n =
        Number(params.get("page")) ||
        (ref &&
          (await json("/reader/quran/page-for-ref/" + ref.replace(":", "/")))
            .page);
      if (n && !disposed) {
        rail?.querySelector<HTMLButtonElement>(".btn-close")?.click();
        select(Number(n), ref || undefined);
      }
    }
    rail?.addEventListener("click", jump);
    const match = (event: Event) => {
      event.preventDefault();
      const selected = (event as CustomEvent<{ page: number; ref: string }>)
        .detail;
      select(selected.page, selected.ref);
      setMatch(selected);
    };
    window.addEventListener("islamdb-mushaf-match", match);
    onCleanup(() => window.removeEventListener("islamdb-mushaf-match", match));
    const phone = matchMedia(
      "(max-width:600px), (orientation:landscape) and (max-height:600px) and (pointer:coarse)",
    );
    const resize = () => {
      if (phone.matches) dialog.close();
    };
    const fullscreen = () => {
      if (owned && !document.fullscreenElement && dialog.open) dialog.close();
    };
    phone.addEventListener("change", resize);
    document.addEventListener("fullscreenchange", fullscreen);
    if (
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    )
      document.documentElement
        .requestFullscreen()
        .then(() => {
          owned = true;
          if (disposed && document.fullscreenElement)
            void document.exitFullscreen().catch(() => {});
        })
        .catch(() => {})
        .finally(showDialog);
    else queueMicrotask(showDialog);
    onCleanup(() => {
      disposed = true;
      audio.stop();
      rail?.removeEventListener("click", jump);
      if (rail) home.replaceWith(rail);
      phone.removeEventListener("change", resize);
      document.removeEventListener("fullscreenchange", fullscreen);
      if (owned && document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
    });
  });
  function close() {
    p.close(page(), reference());
  }
  let startX = 0,
    startY = 0,
    suppress = false,
    lastWheel = 0,
    wheelDistance = 0,
    wheelTurned = false;
  return (
    <dialog
      ref={dialog}
      class="mushaf-spread quran-mushaf-book"
      aria-label="Full-screen Mushaf"
      onClose={close}
      onKeyDown={(e) => {
        if (
          (e.target as Element).closest(
            "input,select,.offcanvas,[role=menu],dialog dialog",
          ) ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey
        )
          return;
        const vertical =
          dialog.scrollHeight <= dialog.clientHeight + 1 &&
          !(e.target as Element).closest("button,nav") &&
          ["ArrowDown", "ArrowUp"].includes(e.key);
        if (vertical || e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          turn(e.key === "ArrowLeft" || e.key === "ArrowDown" ? 2 : -2);
        }
      }}
    >
      <header class="quran-mushaf-book-controls">
        <button
          aria-label="Next spread"
          disabled={first() >= 603}
          onClick={() => turn(2)}
        >
          <Icon name="chevron-left" />
        </button>
        <span role="status">
          Pages {first()}–{first() + 1}
        </span>
        <button
          aria-label="Previous spread"
          disabled={first() === 1}
          onClick={() => turn(-2)}
        >
          <Icon name="chevron-right" />
        </button>
        <Suspense>
          <label class="quran-mushaf-slider">
            <input
              type="range"
              dir="rtl"
              min="1"
              max="604"
              aria-label="Go to Mushaf page"
              value={preview()}
              aria-valuetext={label()}
              onPointerUp={() => dialog.focus({ preventScroll: true })}
              onInput={(e) => setPreview(e.currentTarget.valueAsNumber)}
              onChange={(e) => select(e.currentTarget.valueAsNumber)}
            />
            <span>{label()}</span>
          </label>
        </Suspense>
        <button
          aria-label="Close full-screen Mushaf"
          autofocus
          onClick={() => dialog.close()}
        >
          <Icon name="x-lg" />
        </button>
      </header>
      <Suspense fallback={<p role="status">Loading…</p>}>
          <FeedbackMessage error message={spread.latest?.error} retry={() => refetch()} />
          <div
            class="facing-pages quran-mushaf-spread"
            data-mushaf-turn={displayed().direction}
            dir="rtl"
            style={{
              "--mushaf-rows": Math.max(
                1,
                ...(spread.latest?.pages || []).map((row) => row.lines.length),
              ),
            }}
            onPointerDown={(e) => {
              startX = e.clientX;
              startY = e.clientY;
              suppress = false;
            }}
            onPointerUp={(e) => {
              const dx = e.clientX - startX;
              if (
                Math.abs(dx) > 36 &&
                Math.abs(dx) > 1.25 * Math.abs(e.clientY - startY)
              ) {
                suppress = true;
                turn(dx > 0 ? 2 : -2);
              }
            }}
            ref={(el) =>
              el.addEventListener(
                "click",
                (e) => {
                  if (suppress) {
                    e.preventDefault();
                    e.stopPropagation();
                    suppress = false;
                  }
                },
                true,
              )
            }
            onWheel={(e) => {
              if (e.ctrlKey || Math.abs(e.deltaX) <= 1.25 * Math.abs(e.deltaY))
                return;
              if (e.timeStamp - lastWheel > 180) {
                wheelDistance = 0;
                wheelTurned = false;
              }
              lastWheel = e.timeStamp;
              wheelDistance += e.deltaX * (e.deltaMode === 1 ? 16 : 1);
              if (!wheelTurned && Math.abs(wheelDistance) > 45) {
                wheelTurned = true;
                turn(wheelDistance < 0 ? 2 : -2);
              }
            }}
          >
            <For each={spread.latest?.pages}>
              {(leaf, i) => (
                <div
                  class="quran-mushaf-leaf"
                  style={{
                    "--mushaf-opening-lines": Math.max(
                      0,
                      leaf.lines.findIndex(
                        (line: Row) => line.line_type === "ayah",
                      ),
                    ),
                  }}
                  aria-label={"Mushaf page " + leaf.page}
                  onFocusIn={() => select(leaf.page)}
                  onClick={() => select(leaf.page)}
                >
                  <MushafPage
                    bookmark={p.bookmark}
                    page={leaf.page}
                    lines={leaf.lines}
                    words={leaf.words}
                    leaf
                    practice={false}
                    selectedRef={
                      match()?.page === leaf.page ? match()?.ref : leaf.page === p.entry ? p.entryRef : undefined
                    }
                    onSelect={w => select(leaf.page, w.surah + ":" + w.ayah)}
                    onAudioEnded={nextAudio}
                    audioWords={spreadWords()}
                    hideAudioControls={i() === 0}
                  />
                </div>
              )}
            </For>
          </div>
      </Suspense>
      <Show when={audio.scope()}>
        <QuranAudioDock />
      </Show>
    </dialog>
  );
}

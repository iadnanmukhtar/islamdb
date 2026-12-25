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
import { createPageTurn } from "../reader/page-turn";
import { attachPageTurnGestures } from "../reader/page-turn-gestures";
import { enterReaderFullscreen } from "../reader/reader-fullscreen";
import { loadDrawerNavigation } from "./quran-navigation-data";
import { MushafReading } from "./mushaf-reading";
import { MushafPage } from "./mushaf-practice";
import { followMushafAudio } from "./mushaf-audio-page";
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
  const motion = createPageTurn();
  let paper: HTMLDivElement;
  let displayed = 0;
  const [spread, { refetch }] = createResource(first, async (start) => {
    if (displayed && displayed !== start) motion.begin(paper, start > displayed);
    else motion.cancel();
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
  createEffect(() => {
    if (spread.loading) return;
    displayed = Number(spread.latest?.pages[0]?.page) || 0;
    if (!displayed) return motion.cancel();
    // Suspense reattaches the spread after its page components have rendered.
    const frame = requestAnimationFrame(() => motion.finish(paper));
    onCleanup(() => cancelAnimationFrame(frame));
  });
  onCleanup(motion.cancel);
  const spreadWords = createMemo(() => spread.latest?.pages.flatMap(row => row.words) ?? []);
  const [match, setMatch] = createSignal<{ page: number; ref: string }>();
  followMushafAudio(audio.currentRef, () => spread.latest?.pages ?? [], (n, key) => {
    setReference(key);
    setPage(n);
    setPreview(n);
  });
  const label = () => {
    const juz = navigation()
      ?.juz.filter((j) => Number(j.startPage) <= preview())
      .at(-1);
    return "Page " + preview() + (juz ? " · Juz " + juz.num : "");
  };
  let dialog!: HTMLDialogElement,
    disposed = false;
  function select(n: number, ref?: string) {
    if (n < 1 || n > 604) return;
    if (n !== first() && n !== first() + 1) {
      audio.stop();
    }
    if (ref || n !== page()) setReference(ref);
    setMatch(undefined);
    setPage(n);
    setPreview(n);
  }
  const turn = (delta: number) => select(first() + delta);
  onMount(() => {
    const showDialog = () => {
      if (dialog.isConnected && !dialog.open) dialog.showModal();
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
    phone.addEventListener("change", resize);
    const leaveFullscreen = enterReaderFullscreen(() => dialog.close(), showDialog);
    onCleanup(() => {
      disposed = true;
      audio.stop();
      rail?.removeEventListener("click", jump);
      if (rail) home.replaceWith(rail);
      phone.removeEventListener("change", resize);
      leaveFullscreen();
    });
  });
  function close() {
    p.close(page(), reference());
  }
  function mountPaper(element: HTMLDivElement) {
    paper = element;
    onCleanup(attachPageTurnGestures(element, direction => turn(2 * direction), () => true));
  }
  return (
    <dialog
      ref={dialog}
      class="mushaf-spread quran-mushaf-book"
      aria-label="Full-screen Mushaf"
      onClose={close}
      onKeyDown={(e) => {
        if (
          (e.target as Element).closest("dialog") !== dialog ||
          (e.target as Element).closest(
            "input,select,.offcanvas,[role=menu]",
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
        <MushafReading />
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
            ref={mountPaper}
            dir="rtl"
            style={{
              "--mushaf-rows": Math.max(
                1,
                ...(spread.latest?.pages || []).map((row) => row.lines.length),
              ),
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

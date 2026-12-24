import { useReadingState } from "./reading-state";
import { nquranQueue } from "./nquran-audio";
import { browserStorage } from "../../shared/browser-storage";
import { IconButton } from "../../shared/icon-button";
import {
  createContext,
  createEffect,
  on,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  useContext,
  type ParentProps,
} from "solid-js";
import { json } from "../../shared/data";
import { loadDrawerNavigation } from "./quran-navigation-data";
import { devicePreferences } from "../settings/preferences";
import { QuranIconPicker } from "./quran-icon-picker";

type Clip = { verseKey: string; url: string; startMs: number; endMs: number };

// Study includes the invocation. Recordings start at the first numbered ayah.
export function recitationRange(from: string, to: string) {
  if (to === "1:0") return;
  return { from: from === "1:0" ? "1:1" : from, to };
}

const speeds = [1, 1.25, 1.5, 2, 2.5, 3];
function createPlayback() {
  const { reading } = useReadingState();
  const readingId = () => reading()[0];
  createEffect(on(readingId, stop, { defer: true }));
  let queue: ReturnType<typeof nquranQueue> | undefined;
  let refs: string[] = [];
  const [scope, setScope] = createSignal("");
  const [playing, setPlaying] = createSignal(false),
    [loading, setLoading] = createSignal(false);
  const [repeat, setRepeat] = createSignal(false),
    [speed, setSpeed] = createSignal(1);
  const [index, setIndex] = createSignal(0),
    [reciter, setReciter] = createSignal("juhani");
  const [reciters, setReciters] = createSignal<{ slug: string; reciter_name: string }[]>([]);
  const [disabledReciters, setDisabledReciters] = createSignal<string[]>([]);
  const enabledReciters = createMemo(() => reciters().filter(row => !disabledReciters().includes(row.slug)));
  let fetchingReciters = false;
  async function loadReciters() {
    if (fetchingReciters || reciters().length) return;
    fetchingReciters = true;
    try {
      setReciters(await json("/reader/quran/reciters"));
    } catch {
      // Retry when the reader next uses the picker.
    } finally {
      fetchingReciters = false;
    }
  }
  const [error, setError] = createSignal("");
  const [currentRef,setCurrentRef]=createSignal("");
  let finished: (()=>void) | undefined;
  let media: HTMLAudioElement | undefined,
    playlist: Clip[] = [],
    revision = 0;
  onMount(() => {
    const syncReciter = () => {
      const preferences = devicePreferences().audio;
      setDisabledReciters(preferences?.disabledReciters || []);
      changeReciter(preferences?.preferredReciter || "juhani");
    };
    syncReciter();
    window.addEventListener("islamdb-audio-preferences", syncReciter);
    onCleanup(() => window.removeEventListener("islamdb-audio-preferences", syncReciter));
    const saved = Number(
      browserStorage("sessionStorage")?.getItem("hadithdb.quranPassagePlaybackRate"),
    );
    if (speeds.includes(saved)) setSpeed(saved);
  });
  function stop() {
    ++revision;
    finished=undefined;
    setCurrentRef("");
    setError("");
    queue?.clear();
    queue = undefined;
    refs = [];
    releasePlayer();
    playlist = [];
    setScope("");
    setIndex(0);
    setPlaying(false);
    setLoading(false);
    setRepeat(false);
  }
  function releasePlayer() {
    if (media) {
      media.onended =
        media.ontimeupdate =
        media.onplaying =
        media.onerror =
        media.onpause =
          null;
      media.pause();
      media.removeAttribute("src");
      media.load();
      media = undefined;
    }
  }
  onCleanup(stop);
  function fail() {
    stop();
    setError("Unable to play this recording.");
  }
  function resume() {
    const current = media;
    if (current)
      void current.play().catch((e: Error) => {
        if (media === current && e.name !== "AbortError") fail();
      });
  }
  function bindPlayer(player: HTMLAudioElement) {
    media = player;
    player.onplaying = () => {
      setLoading(false);
      setPlaying(true);
    };
    player.onpause = () => setPlaying(false);
    player.onerror = fail;
  }
  async function cueReading(n: number, source: NonNullable<typeof queue>, previous?: string) {
    const own = ++revision;
    releasePlayer();
    setPlaying(false);
    setLoading(true);
    try {
      const { urls, player } = await source.take(n);
      if (revision !== own) return;
      // Adjacent canonical ayat may share a recording in this numbering.
      let part = urls[0] === previous ? 1 : 0;
      if (part === urls.length) return cue(n + 1, previous);
      bindPlayer(player);
      function playPart() {
        if (player.src !== urls[part]) player.src = urls[part];
        player.playbackRate = speed();
        resume();
      }
      player.onended = () => {
        if (++part < urls.length) playPart();
        else cue(n + 1, urls[part - 1]);
      };
      playPart();
      source.preload(n + 1);
    } catch {
      if (revision === own) fail();
    }
  }
  function cue(n: number, previous?: string) {
    if (n >= (queue ? refs.length : playlist.length)) {
      if (repeat()) { n = 0; previous = undefined; }
      else { const done=finished;stop();done?.();return; }
    }
    if (queue) {
      if (!refs[n]) return;
      setIndex(n);
      setCurrentRef(refs[n]);
      void cueReading(n, queue, previous);
      return;
    }
    const clip = playlist[n];
    if (!clip || !media) return;
    setIndex(n);
    setCurrentRef(clip.verseKey);
    if (media.src !== clip.url) media.src = clip.url;
    media.currentTime = clip.startMs / 1000;
    media.playbackRate = speed();
    resume();
  }
  async function start(from: string, to?: string, onEnded?:()=>void, startAt?: string) {
    stop();
    finished=onEnded;
    setError("");
    setLoading(true);
    setScope(to ? from + "-" + to : from);
    const own = revision;
    try {
      const [surah, first] = from.split(":");
      const lastSurah = to?.split(":")[0] ?? surah;
      const chapters = to && lastSurah === surah ? [] : (await loadDrawerNavigation()).surahs;
      if (own !== revision) return;
      const last = to?.split(":")[1] ?? String(chapters.find(c => c.num === Number(surah))!.ayahs);
      setScope(from + "-" + lastSurah + ":" + last);
      const ranges = Array.from({ length: Number(lastSurah) - Number(surah) + 1 }, (_, i) => {
        const s = Number(surah) + i;
        return {
          s, from: i ? 1 : Math.max(1, +first),
          to: s === Number(lastSurah) ? Number(last) : Number(chapters.find(c => c.num === s)!.ayahs),
        };
      });
      const id = readingId();
      if (id !== 1) {
        refs = ranges.flatMap(({ s, from, to }) =>
          Array.from({ length: to - from + 1 }, (_, i) => s + ":" + (from + i)));
        const initial = startAt ? refs.indexOf(startAt) : 0;
        if (!refs[initial]) throw Error();
        queue = nquranQueue(id, refs);
        return cue(initial);
      }
      const tracks = await Promise.all(ranges.map(async ({ s, from, to }) => {
        const params = new URLSearchParams({ s: String(s), from: String(from), to: String(to), reciter: reciter() });
        return (await json("/proxy/quran-audio/passage?" + params)).audio as Clip[];
      }));
      if (own !== revision) return;
      playlist = tracks.flat();
      if (!playlist?.length) throw Error();
      const player = new Audio();
      bindPlayer(player);
      player.onended = () => {
        let last = index();
        while (playlist[last + 1]?.url === playlist[last].url) last++;
        cue(last + 1);
      };
      player.ontimeupdate = () => {
        if (player.paused || player.seeking) return;
        const positionMs = player.currentTime * 1000;
        let n = index();
        const track = playlist[n].url;
        // Ayah timestamps drive highlighting while the surah recording keeps playing.
        while (playlist[n - 1]?.url === track && positionMs < playlist[n].startMs) n--;
        while (playlist[n + 1]?.url === track && positionMs >= playlist[n + 1].startMs) n++;
        if (n !== index()) {
          setIndex(n);
          setCurrentRef(playlist[n].verseKey);
        }
        if (playlist[n + 1]?.url !== track && positionMs >= playlist[n].endMs) cue(n + 1);
      };
      const initialIndex = startAt ? playlist.findIndex(clip => clip.verseKey === startAt) : 0;
      if (initialIndex < 0) throw Error();
      cue(initialIndex);
    } catch {
      if (own === revision) fail();
    }
  }
  function toggle() {
    if (playing()) media?.pause();
    else if (!loading()) resume();
  }
  function cycleSpeed() {
    const rate = speeds[(speeds.indexOf(speed()) + 1) % speeds.length];
    setSpeed(rate);
    if (media) media.playbackRate = rate;
    browserStorage("sessionStorage")?.setItem("hadithdb.quranPassagePlaybackRate", String(rate));
  }
  function changeReciter(value: string) {
    setReciter(value);
    const range = scope().split("-");
    if (readingId() === 1 && scope()) void start(range[0], range[1], finished, currentRef() || undefined);
  }
  return {
    scope,
    currentRef,
    playing,
    loading,
    repeat,
    speed,
    index,
    reciter,
    error,
    start,
    stop,
    selection(from: string, to = from) {
      const range = recitationRange(from, to);
      if (range) return { play: () => start(range.from, range.to), stop };
    },
    matches(from: string, to: string) {
      const range = recitationRange(from, to);
      return !!range && scope() === range.from + "-" + range.to;
    },
    toggle,
    cycleSpeed,
    changeReciter,
    enabledReciters,
    loadReciters,
    step: (delta: number) => cue(index() + delta),
    toggleRepeat: () => setRepeat(!repeat()),
  };
}
const AudioContext = createContext<ReturnType<typeof createPlayback>>();
export function QuranAudioProvider(p: ParentProps) {
  return (
    <AudioContext.Provider value={createPlayback()}>
      {p.children}
    </AudioContext.Provider>
  );
}
export function useQuranAudio() {
  return useContext(AudioContext)!;
}

export function QuranAudioDock() {
  const a = useQuranAudio();
  return (
    <nav
      class="reading-dock quran-audio-dock"
      aria-label="Quran audio controls"
    >
      <IconButton
        label="Previous Quran verse"
        icon="skip-backward-fill"
        disabled={a.loading() || !a.index()}
        onClick={() => a.step(-1)}
      />
      <IconButton
        label="Repeat Quran passage"
        icon="repeat"
        disabled={a.loading()}
        aria-pressed={a.repeat()}
        onClick={a.toggleRepeat}
      />
      <IconButton
        label={a.playing() ? "Pause Quran audio" : "Play Quran audio"}
        icon={a.playing() ? "pause-fill" : "play-fill"}
        disabled={a.loading()}
        onClick={a.toggle}
      />
      <IconButton label="Stop Quran audio" icon="stop-fill" onClick={a.stop} />
      <button
        aria-label={"Playback speed x" + a.speed()}
        disabled={a.loading()}
        onClick={a.cycleSpeed}
      >
        x{a.speed() === 2 ? "2.0" : a.speed()}
      </button>
      <IconButton
        label="Next Quran verse"
        icon="skip-forward-fill"
        disabled={a.loading()}
        onClick={() => a.step(1)}
      />
    </nav>
  );
}
export function QuranAudioControls(p: {
  from: string;
  to: string;
  placement: "desktop" | "phone" | "mushaf";
  label?: string;
  containsAyah?: (ref: string) => boolean;
}) {
  const a = useQuranAudio();
  onMount(a.loadReciters);
  const active = () => p.containsAyah
    ? p.containsAyah(a.currentRef() || a.scope().split("-")[0])
    : a.matches(p.from, p.to);
  function playMushaf(from: string) {
    const surah = Number(from.split(":")[0]);
    return a.start(from, undefined, surah < 114 ? () => void playMushaf((surah + 1) + ":1") : undefined);
  }
  function togglePlayback() {
    if (active()) a.toggle();
    else if (p.containsAyah) void playMushaf(p.from);
    else void a.start(p.from, p.to);
  }
  return (
    <div class={"quran-passage-audio quran-passage-audio-" + p.placement}>
      <QuranIconPicker icon="headphones" label="Choose reciter" value={a.reciter()}
        load={a.loadReciters} onChange={a.changeReciter}>
        <For each={a.enabledReciters()} fallback={<option disabled value={a.reciter()}>{a.reciter()}</option>}>
          {row => <option value={row.slug} selected={row.slug === a.reciter()}>{row.reciter_name}</option>}
        </For>
      </QuranIconPicker>
      <div class="btn-group" role="group" aria-label={"Quran "+(p.label || "subsection")+" audio"}>
        <IconButton
          label={
            active() && a.playing() ? "Pause "+(p.label || "subsection") : "Play "+(p.label || "subsection")
          }
          icon={active() && a.playing() ? "pause-fill" : "play-fill"}
          disabled={active() && a.loading()}
          onClick={togglePlayback}
        />
        <Show when={active()}>
          <IconButton label="Stop audio" icon="stop-fill" onClick={a.stop} />
        </Show>
      </div>
    </div>
  );
}

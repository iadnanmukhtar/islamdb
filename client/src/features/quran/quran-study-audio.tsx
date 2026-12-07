import { browserStorage } from "../../shared/browser-storage";
import { IconButton } from "../../shared/icon-button";
import {
  createContext,
  createResource,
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
import { Icon } from "../../shared/icon";

type Clip = { verseKey: string; url: string; startMs: number; endMs: number };
const speeds = [1, 1.25, 1.5, 2, 2.5, 3];
function createPlayback() {
  const [scope, setScope] = createSignal("");
  const [playing, setPlaying] = createSignal(false),
    [loading, setLoading] = createSignal(false);
  const [repeat, setRepeat] = createSignal(false),
    [speed, setSpeed] = createSignal(1);
  const [index, setIndex] = createSignal(0),
    [reciter, setReciter] = createSignal("juhani");
  const [error, setError] = createSignal("");
  const [currentRef,setCurrentRef]=createSignal("");
  let finished: (()=>void) | undefined;
  let media: HTMLAudioElement | undefined,
    playlist: Clip[] = [],
    revision = 0;
  onMount(() => {
    const syncReciter = () => changeReciter(devicePreferences().audio?.preferredReciter || "juhani");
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
    playlist = [];
    setScope("");
    setIndex(0);
    setPlaying(false);
    setLoading(false);
    setRepeat(false);
  }
  onCleanup(stop);
  function fail() {
    stop();
    setError("Unable to play this recitation.");
  }
  function resume() {
    const current = media;
    if (current)
      void current.play().catch((e: Error) => {
        if (media === current && e.name !== "AbortError") fail();
      });
  }
  function cue(n: number) {
    if (n >= playlist.length) {
      if (repeat()) n = 0;
      else { const done=finished;stop();done?.();return; }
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
      const ranges = Array.from({length:Number(lastSurah)-Number(surah)+1}, (_,i)=>{
        const s=Number(surah)+i;
        return new URLSearchParams({s:String(s),from:i ? "1" : String(Math.max(1,+first)),
          to:s===Number(lastSurah) ? last : String(chapters.find(c=>c.num===s)!.ayahs),reciter:reciter()});
      });
      const tracks = await Promise.all(ranges.map(async params=>{
        const response=await fetch("/quran/api/proxy/quran-audio/passage?"+params);
        if(!response.ok) throw Error();
        return (await response.json()).audio as Clip[];
      }));
      if (own !== revision) return;
      playlist = tracks.flat();
      if (!playlist?.length) throw Error();
      const player = (media = new Audio());
      player.onplaying = () => {
        setLoading(false);
        setPlaying(true);
      };
      player.onpause = () => setPlaying(false);
      player.onerror = fail;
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
    if (scope()) void start(range[0], range[1], finished, currentRef() || undefined);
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
    toggle,
    cycleSpeed,
    changeReciter,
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
  const [open, setOpen] = createSignal(false);
  const [choices] = createResource(open, () =>
    json("/reader/quran/reciters").then(rows => rows.filter((row: {slug:string}) => !devicePreferences().audio?.disabledReciters?.includes(row.slug))).catch(() => []),
  );
  const active = () => p.containsAyah
    ? p.containsAyah(a.currentRef() || a.scope().split("-")[0])
    : a.scope() === p.from + "-" + p.to;
  function playMushaf(from: string) {
    const surah = Number(from.split(":")[0]);
    return a.start(from, undefined, surah < 114 ? () => void playMushaf((surah + 1) + ":1") : undefined);
  }
  function togglePlayback() {
    if (active()) a.toggle();
    else if (p.containsAyah) void playMushaf(p.from);
    else void a.start(p.from, p.to);
  }
  let root!: HTMLDivElement;
  onMount(() => {
    const dismiss = (e: Event) => {
      if (!root.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    onCleanup(() => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    });
  });
  return (
    <div
      class={"quran-passage-audio quran-passage-audio-" + p.placement}
      ref={root}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          root.querySelector("button")?.focus();
        }
      }}
    >
      <button
        type="button"
        aria-expanded={open()}
        aria-label={"Choose reciter. Current reciter: " + a.reciter()}
        title={"Reciter: " + a.reciter()}
        onClick={() => setOpen(!open())}
      >
        <Icon name="headphones" />
      </button>
      <Show when={open()}>
        <div class="quran-reciter-menu" aria-label="Reciters">
          <For each={choices()}>
            {(r) => (
              <button
                aria-pressed={r.slug === a.reciter()}
                onClick={() => {
                  a.changeReciter(r.slug);
                  setOpen(false);
                  root.querySelector("button")?.focus();
                }}
              >
                {r.reciter_name}
              </button>
            )}
          </For>
        </div>
      </Show>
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

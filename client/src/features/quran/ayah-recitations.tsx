import { createSignal, createUniqueId, For, onCleanup, onMount, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { json } from "../../shared/data";
import { Icon } from "../../shared/icon";
import "./ayah-dialog.css";
import "./ayah-recitations.css";

type Reading = { id: number; name: string; arabic: string; images: string[] };
type Recitations = { source: string; entries: Reading[] };

export function AyahRecitations(p: { reference: string; chapter: string; stop: () => void }) {
  const [open, setOpen] = createSignal(false);
  return <>
    <button class="btn btn-link recitations-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Icon name="headphones"/> Recitations
    </button>
    <Show when={open() && p.reference} keyed>{reference =>
      <Portal><RecitationDialog reference={reference} chapter={p.chapter} stop={p.stop} close={() => setOpen(false)}/></Portal>
    }</Show>
  </>;
}

function RecitationDialog(p: { reference: string; chapter: string; stop: () => void; close: () => void }) {
  const path = "/reader/quran/recitations/" + p.reference.replace(":", "/");
  const title = createUniqueId();
  const [data, setData] = createSignal<Recitations>();
  const [failed, setFailed] = createSignal(false);
  const [active, setActive] = createSignal<number>();
  const [loading, setLoading] = createSignal(false);
  const [playing, setPlaying] = createSignal(false);
  const [progress, setProgress] = createSignal(0);
  const [error, setError] = createSignal(false);
  let dialog!: HTMLDialogElement;
  let player: HTMLAudioElement | undefined;

  async function refresh() {
    setFailed(false);
    try { setData(await json(path)); }
    catch { setFailed(true); }
  }

  function stop() {
    const old = player;
    player = undefined;
    old?.pause();
    old?.removeAttribute("src");
    old?.load();
    setActive(undefined);
    setProgress(0);
    setPlaying(false);
    setLoading(false);
  }

  async function toggle(id: number) {
    if (active() === id && player && !player.paused) return player.pause();
    p.stop();
    if (active() !== id || error()) stop();
    setActive(id);
    setError(false);
    const audio = player ??= new Audio();
    const fail = () => {
      if (player !== audio) return;
      setError(true);
      setPlaying(false);
      setLoading(false);
    };
    if (audio.src) return audio.play().catch(fail);
    setLoading(true);
    try {
      const files: string[] = await json(path + "/" + id);
      if (audio !== player) return;
      let index = 0;
      audio.onerror = fail;
      audio.onplaying = () => {
        if (audio !== player) return;
        setLoading(false);
        setPlaying(true);
      };
      audio.onpause = () => { if (audio === player) setPlaying(false); };
      audio.ontimeupdate = () => {
        if (audio === player && audio.duration)
          setProgress((index + audio.currentTime / audio.duration) / files.length);
      };
      const next = () => {
        if (audio !== player) return;
        if (!files[index]) return stop();
        audio.src = files[index];
        void audio.play().catch(fail);
      };
      audio.onended = () => { index++; next(); };
      next();
    } catch { fail(); }
  }

  onMount(() => {
    dialog.showModal();
    void refresh();
  });
  onCleanup(stop);
  return <dialog ref={dialog} class="ui-dialog ayah-dialog recitations-dialog" aria-labelledby={title} onClose={p.close}>
    <header class="ayah-dialog-header">
      <h2 id={title}>Recitations · {p.chapter} {p.reference}</h2>
      <button class="btn btn-sm btn-outline-secondary" aria-label="Close" onClick={() => dialog.close()}><Icon name="x-lg"/></button>
    </header>
    <div class="ayah-dialog-body">
      <Show when={failed()}><p role="alert">Couldn’t load recitations. <button class="btn btn-link" onClick={refresh}>Retry</button></p></Show>
      <Show when={!failed() && !data()}><span role="status">Loading recitations…</span></Show>
      <Show when={data()}>{result => <>
        <For each={result().entries}>{row => {
          const current = () => active() === row.id;
          const label = () => current() && playing() ? "Pause" : "Play";
          return <section class="recitation" classList={{"is-active": current()}}>
            <button class="btn recitation-play" aria-label={label() + " " + (row.name || row.arabic)}
              disabled={current() && loading()} onClick={() => toggle(row.id)}>
              <Show when={current() && loading()} fallback={<Icon name={label() === "Play" ? "play-fill" : "pause-fill"}/>}>
                <span class="spinner-border spinner-border-sm" role="status" aria-label="Loading audio"/>
              </Show>
              {row.name}<span lang="ar" dir="rtl">{row.arabic}</span>
            </button>
            <For each={row.images}>{(src, index) =>
              <img loading="lazy" src={src} alt={row.arabic + " · " + p.reference + " (" + (index()+1) + ")"}/>
            }</For>
            <Show when={current()}>
              <Show when={!error()} fallback={<p role="alert">Audio unavailable. Press play to retry.</p>}>
                <progress value={progress()} max="1" aria-label="Playback progress"/>
              </Show>
            </Show>
          </section>;
        }}</For>
        <a href={result().source} target="_blank" rel="noreferrer">Script and audio from NQuran</a>
      </>}</Show>
    </div>
  </dialog>;
}

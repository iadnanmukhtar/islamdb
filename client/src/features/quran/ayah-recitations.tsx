import { ReadingLabel, useReadingCatalog } from "./reading-catalog";
import { editorEnabled } from "../admin/content-editor";
import { Dynamic } from "solid-js/web";
import { recitationPath } from "./nquran-audio";
import { riwayat } from "../../../../shared/riwayat";
import type { AyahDifference } from "../../../../shared/riwayah-words";
import { useReadingState } from "./reading-state";
import { useQuranAudio } from "./quran-study-audio";
import { createEffect, createMemo, on, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { json } from "../../shared/data";
import { Icon } from "../../shared/icon";
import "./ayah-recitations.css";

type Reading = { id: number; name: string; arabic: string; images: string[] };
type Recitations = { entries: Reading[] };

export function AyahRecitations(p: { reference: string; stop: () => void; focus?: {ref:string} }) {
  const { reading } = useReadingState();
  const names = useReadingCatalog();
  const audioDock = useQuranAudio();
  const preferred = () => reading()[0];
  const [expanded, expand] = createSignal<number>();
  const [onlyChanges, filter] = createSignal(true);
  const [differences, setDifferences] = createSignal<Record<number, AyahDifference[]>>();
  const [rulesFailed, setRulesFailed] = createSignal(false);
  const [clock, setClock] = createSignal("");
  async function loadRules() {
    setRulesFailed(false);
    try {
      setDifferences(await json("/reader/quran/reading-differences/" + p.reference.replace(":", "/")));
    } catch { setRulesFailed(true); }
  }
  const path = recitationPath(p.reference);
  const [data, setData] = createSignal<Recitations>();
  const [failed, setFailed] = createSignal(false);
  const [active, setActive] = createSignal<number>();
  const [loading, setLoading] = createSignal(false);
  const [playing, setPlaying] = createSignal(false);
  const [progress, setProgress] = createSignal(0);
  const [error, setError] = createSignal(false);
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
    setClock("");
    setProgress(0);
    setPlaying(false);
    setLoading(false);
  }

  async function toggle(id: number) {
    if (active() === id && player && !player.paused) return player.pause();
    expand(id);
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
        if (audio !== player || !Number.isFinite(audio.duration) || !audio.duration) return;
        setProgress((index + audio.currentTime / audio.duration) / files.length);
        const time = (n: number) => Math.floor(n/60) + ":" + String(Math.floor(n%60)).padStart(2,"0");
        setClock((files.length > 1 ? (index+1) + "/" + files.length + " · " : "") +
          time(audio.currentTime) + " / " + time(audio.duration));
      };
      const next = () => {
        if (audio !== player) return;
        if (!files.length) return fail();
        if (!files[index]) return stop();
        audio.src = files[index];
        void audio.play().catch(fail);
      };
      audio.onended = () => { index++; next(); };
      next();
    } catch { fail(); }
  }

  // Keep the notes available even when the recordings service is offline.
  const catalog = new Map<number, Reading>(riwayat.map(([id,,name]) =>
    [id, {id, name, arabic:"", images:[]}]));
  const recordings = createMemo(() => new Map(data()?.entries.map(row => [row.id,row])));
  const ids = createMemo(() => {
    const all = new Set([preferred(), ...catalog.keys(), ...recordings().keys()]);
    return [...all].filter(id => !onlyChanges() || differences()?.[id]?.length);
  });
  function showRow(id?: number) {
    if (active() !== id) stop();
    expand(id);
  }
  // The preferred transmission may have no indexed change (including Ḥafṣ).
  createEffect(on([preferred, () => p.focus, differences], () => {
    showRow(ids()[0]);
  }));
  createEffect(() => {
    if (audioDock?.playing() || audioDock?.loading()) stop();
  });
  onMount(() => { void refresh(); void loadRules(); });
  onCleanup(stop);
  return <div class="ayah-recitations">
    <header>
      <strong>Compare readings</strong>
      <select class="form-select form-select-sm" aria-label="Filter Qiraat" disabled={!differences() && !rulesFailed()}
        value={onlyChanges() ? "changes" : "all"} onChange={e => {
          filter(e.currentTarget.value === "changes");
          const current = active();
          if (current == null || !ids().includes(current)) showRow(ids()[0]);
        }}>
        <option value="all">All Qiraat</option>
        <option value="changes">With differences</option>
      </select>
    </header>
    <Show when={!data() && !failed()}><small role="status">Loading recordings…</small></Show>
    <Show when={!differences() && !rulesFailed()}><small role="status">Loading comparisons…</small></Show>
    <Show when={failed()}><p role="alert">Couldn’t load recordings. <button class="btn btn-link" onClick={refresh}>Retry</button></p></Show>
    <Show when={rulesFailed()}><p role="alert">Couldn’t load comparisons. <button class="btn btn-link" onClick={loadRules}>Retry</button></p></Show>
    <Show when={differences() && !ids().length}><p>No differences indexed for this ayah.</p></Show>
    <For each={ids()}>{id => {
      const row = () => recordings().get(id) ?? catalog.get(id)!;
      const transmission = () => names()?.transmissions[id];
      const name = () => transmission()?.name ?? (row().name || row().arabic);
      const arabic = () => transmission()?.arabic ?? row().arabic;
      const key = "audio-" + id;
      const editing = () => editorEnabled("reading", key);
      const current = () => active() === id;
      const opened = () => expanded() === id;
      const changes = () => differences()?.[id];
      const label = () => current() && playing() ? "Pause" : "Play";
      return <section class="recitation">
        <div class="recitation-heading">
          <button type="button" class="btn recitation-play" aria-label={label() + " " + name()}
            disabled={!recordings().has(id) || (current() && loading())} onClick={() => toggle(id)}>
            <Show when={current() && loading()} fallback={<Icon name={label() === "Play" ? "play-fill" : "pause-fill"}/>}>
              <span class="spinner-border spinner-border-sm" role="status" aria-label="Loading audio"/>
            </Show>
          </button>
          <Show when={opened()}>
            <button type="button" class="btn" aria-label={"Stop " + name()} disabled={!current()} onClick={stop}>
              <Icon name="stop-fill"/>
            </button>
          </Show>
          <Dynamic component={editing() ? "div" : "button"} type={editing() ? undefined : "button"}
            class="recitation-toggle" aria-expanded={opened()} onClick={(e: MouseEvent) => {
              if (!(e.target as Element).closest(".inline-source")) showRow(opened() ? undefined : id);
            }}>
            <strong><ReadingLabel english id={key} text={name()}/></strong>
            <Show when={id === preferred()}><small>Selected</small></Show>
            <Show when={!opened() && changes()?.length}>
              <bdi lang="ar" dir="rtl">{changes()![0].change.text || "—"}</bdi>
              <Show when={changes()!.length > 1}>+{changes()!.length - 1}</Show>
            </Show>
            <span lang="ar" dir="rtl"><ReadingLabel id={key} text={arabic()}/></span>
            <Icon name={opened() ? "chevron-up" : "chevron-down"}/>
          </Dynamic>
          <Show when={opened()}>
            <div class="recitation-progress">
              <progress value={current() ? progress() : 0} max="1" aria-label="Playback progress"/>
              <Show when={current() && clock()}><small>{clock()}</small></Show>
            </div>
          </Show>
        </div>
        <Show when={opened()}>
          <Show when={current() && error()}><p role="alert">Audio unavailable. Press play to retry.</p></Show>
          <Show when={data() && !recordings().has(id)}>Recording unavailable.</Show>
          <Show when={differences() && !changes()}>Comparison unavailable.</Show>
          <Show when={changes()?.length === 0}>
            <small>{id === 1 ? "Ḥafṣ is the reference reading." : "No differences indexed for this ayah."}</small>
          </Show>
          <For each={changes()}>{({ref, base, change}) =>
            <div class="recitation-rule" data-selected={p.focus?.ref === ref || undefined}>
              <div class="riwayah-forms">
                <span>{transmission()?.narrator ?? name()} <bdi lang="ar" dir="rtl" data-riwayah-layer={change.layer}>{change.text || "—"}</bdi></span>
                <span>Ḥafṣ <bdi lang="ar" dir="rtl">{base}</bdi></span>
              </div>
            </div>
          }</For>
          <For each={row().images}>{(src, index) =>
            <img loading="lazy" src={src} alt={arabic() + " · " + p.reference + " (" + (index()+1) + ")"}/>
          }</For>
        </Show>
      </section>;
    }}</For>
  </div>;
}

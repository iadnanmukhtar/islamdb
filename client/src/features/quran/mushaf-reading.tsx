import { batch, createSignal, createMemo, For } from "solid-js";
import { riwayat, scriptsFor, textEditions, type Riwayah } from "../../../../shared/riwayat";
import { useLocation } from "@solidjs/router";
import { browserStorage } from "../../shared/browser-storage";
import { chooseScript, script } from "../settings/reader-settings";
import { useQuranAudio } from "./quran-study-audio";

const fields: Record<string, string> = { "indo-pak": "body_indopak", warsh: "body_warsh", uthmani: "body" };

// The scrolling Mushaf tracks the visible page with replaceState. Keep script
// changes on the same history entry so an open book and its position survive.
const [addressRevision, refreshAddress] = createSignal(0);
export function mushafSearch(search: string) {
  addressRevision();
  return typeof window !== "undefined" && window.location.pathname.startsWith("/quran/page/")
    ? window.location.search : search;
}

function editionOf(field: string) {
  return Object.keys(fields).find(key => fields[key] === field) || "uthmani";
}

export function useReaderScript() {
  const location = useLocation();
  const audio = useQuranAudio();
  const mushaf = () => location.pathname.startsWith("/quran/page/");
  const state = createMemo(() => {
    const params = new URLSearchParams(mushaf() ? mushafSearch(location.search) : "");
    const requested = riwayat.find(r => r[1] === params.get("riwayah"));
    const key = params.get("script");
    const candidate = key && Object.hasOwn(fields, key) ? fields[key] : requested ? "body" : script();
    const fallback = candidate === "body_warsh" ? "warsh" : "hafs";
    const reading = requested ?? riwayat.find(r => r[1] === fallback)!;
    const allowed = scriptsFor(reading[1]).map(s => fields[s]);
    return { reading, allowed, field: allowed.includes(candidate) ? candidate : "body" };
  });
  const field = () => state().field;
  const reading = () => state().reading;
  const edition = () => editionOf(field());
  function change(id: Riwayah, value: string) {
    if (id !== reading()[1]) audio.stop();
    if (reading()[1] === "hafs" && id !== "hafs")
      browserStorage("localStorage")?.setItem("mushaf-hafs-script", field());
    batch(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("script", editionOf(value));
      url.searchParams.set("riwayah", id);
      history.replaceState(history.state, "", url);
      refreshAddress(n => n + 1);
      chooseScript(value);
    });
  }
  function select(value: string) {
    if (!mushaf()) return chooseScript(value);
    change(state().allowed.includes(value) ? reading()[1] : value === "body_warsh" ? "warsh" : "hafs", value);
  }
  function switchReading(value: string) {
    const id = riwayat.find(r => r[1] === value)?.[1];
    if (!id) return;
    const indo = id === "hafs" && browserStorage("localStorage")?.getItem("mushaf-hafs-script") === "body_indopak";
    change(id, id === "warsh" ? "body_warsh" : indo ? "body_indopak" : "body");
  }
  return { field, edition, reading, select, switchReading, allowed: () => state().allowed };
}

export function MushafReading() {
  const { reading, switchReading } = useReaderScript();
  return <label class="mushaf-reading">
    <span aria-hidden="true">{reading()[2]} <i class="bi bi-chevron-down" /></span>
    <select aria-label="Mushaf reading" value={reading()[1]}
      onChange={e => switchReading(e.currentTarget.value)}>
      <For each={riwayat}>{([, id, narrator, teacher]) =>
        <option value={id} selected={reading()[1] === id}>{narrator} ʿan {teacher}{id === "hafs" || textEditions[id] ? "" : " · Draft"}</option>
      }</For>
    </select>
  </label>;
}

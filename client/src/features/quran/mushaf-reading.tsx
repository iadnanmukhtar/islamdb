import { migrateWarshScript } from "../../shared/mushaf-url";
import { batch, createSignal, createMemo, createEffect, createUniqueId, onCleanup, Show, For } from "solid-js";
import { riwayat, scriptsFor, type Riwayah } from "../../../../shared/riwayat";
import { useLocation } from "@solidjs/router";
import { browserStorage } from "../../shared/browser-storage";
import { auth } from "../../shared/data";
import { preferred, rememberPair } from "./mushaf-preference";
import { chooseScript, script } from "../settings/reader-settings";
import { useQuranAudio } from "./quran-study-audio";

const fields: Record<string, string> = { "indo-pak": "body_indopak", warsh: "body_warsh", uthmani: "body" };

// The scrolling Mushaf tracks the visible page with replaceState. Keep script
// changes on the same history entry so an open book and its position survive.
const [addressRevision, refreshAddress] = createSignal(0);
export function mushafSearch(search: string) {
  addressRevision();
  return typeof window !== "undefined" && (window.location.pathname.startsWith("/quran/page/") || window.location.pathname === "/quran/review")
    ? window.location.search : search;
}

function editionOf(field: string) {
  return Object.keys(fields).find(key => fields[key] === field) || "uthmani";
}

export function canonicalizeMushafScript(url: URL) {
  if (!migrateWarshScript(url.searchParams) && url.searchParams.get("script") !== "uthmani") return;
  // A script-only link selects Hafs. Keep that override when removing
  // the default script if a device or account could supply another pair.
  if (!url.searchParams.has("riwayah") && (auth()?.uid || preferred()))
    url.searchParams.set("riwayah", "hafs");
  url.searchParams.delete("script");
  replaceAddress(url);
}

function replaceAddress(url: URL) {
  history.replaceState(history.state, "", url);
  refreshAddress(n => n + 1);
}

export function useReaderScript() {
  const location = useLocation();
  const audio = useQuranAudio();
  const mushaf = () => location.pathname.startsWith("/quran/page/");
  const review = () => {
    const params = new URLSearchParams(location.search);
    return location.pathname.replace(/\/$/, "") === "/quran/review" ||
      (mushaf() && (params.has("review") || params.has("reviewRef")));
  };
  const state = createMemo(() => {
    const params = new URLSearchParams(mushaf() || review() ? mushafSearch(location.search) : "");
    if (review()) {
      const chosen = params.get("script") ?? (params.has("riwayah") ? "uthmani" : preferred()?.script);
      return { reading: riwayat[0], field: chosen === "indo-pak" ? "body_indopak" : "body" };
    }
    migrateWarshScript(params);
    const saved = mushaf() && !params.has("riwayah") && !params.has("script") ? preferred() : undefined;
    const requested = riwayat.find(r => r[1] === (params.get("riwayah") ?? saved?.riwayah));
    const key = requested?.[1] === "warsh" ? "warsh" : params.get("script") ?? saved?.script;
    const candidate = key && Object.hasOwn(fields, key) ? fields[key] : mushaf() ? "body" : script();
    const fallback = candidate === "body_warsh" ? "warsh" : "hafs";
    const reading = requested ?? riwayat.find(r => r[1] === fallback)!;
    const allowed = scriptsFor(reading[1]).map(s => fields[s]);
    return { reading, field: allowed.includes(candidate) ? candidate : "body" };
  });
  const field = () => state().field;
  const reading = () => state().reading;
  const readingName = () => reading()[2] + " ʿan " + reading()[3];
  const edition = () => editionOf(field());
  function change(id: Riwayah, value: string) {
    if (id !== reading()[1]) audio.stop();
    if (reading()[1] === "hafs" && id !== "hafs")
      browserStorage("localStorage")?.setItem("mushaf-hafs-script", field());
    batch(() => {
      const url = new URL(window.location.href);
      const edition = editionOf(value);
      if (edition !== "indo-pak") url.searchParams.delete("script");
      else url.searchParams.set("script", edition);
      url.searchParams.set("riwayah", id);
      replaceAddress(url);
      if (review()) return;
      rememberPair({ riwayah: id, script: edition });
      chooseScript(value);
    });
  }
  function select(value: string) {
    if (review()) return change("hafs", value);
    if (!mushaf()) return chooseScript(value);
    change(value === "body_warsh" ? "warsh" : "hafs", value);
  }
  function switchReading(value: string) {
    const id = riwayat.find(r => r[1] === value)?.[1];
    if (!id) return;
    if (id === "warsh") return change(id, "body_warsh");
    if (id === reading()[1]) return change(id, field());
    const saved = preferred();
    if (id === saved?.riwayah) return change(id, fields[saved.script]);
    const indo = id === "hafs" && browserStorage("localStorage")?.getItem("mushaf-hafs-script") === "body_indopak";
    change(id, indo ? "body_indopak" : "body");
  }
  return { field, edition, reading, readingName, select, switchReading };
}

function filterKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\p{M}ʿʾ’'\sـ-]/gu, "");
}

function narrator(id: Riwayah, arabic: string) {
  const name = riwayat.find(row => row[1] === id)![2];
  return { id, name, arabic };
}

const standard = narrator("hafs", "حَفْصٌ");
const regions = [
  { name: "Madinah", arabic: "الْمَدِينَةُ", teachers: [
    { name: "Nāfiʿ", arabic: "نَافِعٌ", readings: [narrator("qalun", "قَالُونُ"), narrator("warsh", "وَرْشٌ")] },
    { name: "Abū Jaʿfar", arabic: "أَبُو جَعْفَرٍ", readings: [narrator("ibn-wardan", "اِبْنُ وَرْدَانَ"), narrator("ibn-jammaz", "اِبْنُ جَمَّازٍ")] },
  ] },
  { name: "Makkah", arabic: "مَكَّةُ", teachers: [
    { name: "Ibn Kathīr", arabic: "اِبْنُ كَثِيرٍ", readings: [narrator("bazzi", "الْبَزِّيُّ"), narrator("qunbul", "قُنْبُلٌ")] },
  ] },
  { name: "Basrah", arabic: "الْبَصْرَةُ", teachers: [
    { name: "Abū ʿAmr", arabic: "أَبُو عَمْرٍو", readings: [narrator("duri-abu-amr", "الدُّورِيُّ"), narrator("susi", "السُّوسِيُّ")] },
    { name: "Yaʿqūb", arabic: "يَعْقُوبُ", readings: [narrator("ruways", "رُوَيْسٌ"), narrator("rawh", "رَوْحٌ")] },
  ] },
  { name: "Damascus", arabic: "دِمَشْقُ", teachers: [
    { name: "Ibn ʿĀmir", arabic: "اِبْنُ عَامِرٍ", readings: [narrator("hisham", "هِشَامٌ"), narrator("ibn-dhakwan", "اِبْنُ ذَكْوَانَ")] },
  ] },
  { name: "Kufah", arabic: "الْكُوفَةُ", teachers: [
    { name: "ʿĀṣim", arabic: "عَاصِمٌ", readings: [standard, narrator("shubah", "شُعْبَةُ")] },
    { name: "Ḥamzah", arabic: "حَمْزَةُ", readings: [narrator("khalaf-hamzah", "خَلَفٌ"), narrator("khallad", "خَلَّادٌ")] },
    { name: "al-Kisāʾī", arabic: "الْكِسَائِيُّ", readings: [narrator("abu-al-harith", "أَبُو الْحَارِثِ"), narrator("duri-kisai", "الدُّورِيُّ")] },
    { name: "Khalaf al-ʿĀshir", arabic: "خَلَفٌ الْعَاشِرُ", readings: [narrator("ishaq", "إِسْحَاقُ"), narrator("idris", "إِدْرِيسُ")] },
  ] },
];

export function MushafReading() {
  const { reading, switchReading } = useReaderScript();
  const panelId = createUniqueId();
  let trigger!: HTMLButtonElement, panel!: HTMLDivElement, input!: HTMLInputElement;
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [expanded, setExpanded] = createSignal("");
  const key = createMemo(() => filterKey(query()));
  const matches = (item: { name: string; arabic: string }) =>
    filterKey(item.name).includes(key()) || filterKey(item.arabic).includes(key());
  const results = createMemo(() => regions.map(region => ({
    ...region, teachers: region.teachers.map(teacher => ({
      ...teacher, readings: matches(region) || matches(teacher)
        ? teacher.readings : teacher.readings.filter(matches),
    })).filter(teacher => teacher.readings.length),
  })).filter(region => region.teachers.length));

  const showStandard = () => matches(standard) || "standard".includes(key());
  function choose(id: Riwayah) {
    panel.hidePopover();
    trigger.focus();
    switchReading(id);
  }

  function position() {
    const rect = trigger.getBoundingClientRect();
    const height = window.visualViewport?.height ?? innerHeight;
    const below = rect.bottom + 6;
    const above = below > height / 2;
    panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8)) + "px";
    panel.style.top = above ? "auto" : below + "px";
    panel.style.bottom = above ? innerHeight - rect.top + 6 + "px" : "auto";
    panel.style.maxHeight = Math.max(120, above ? rect.top - 14 : height - below - 8) + "px";
  }
  createEffect(() => {
    if (!open()) return;
    position();
    window.addEventListener("resize", position);
    window.visualViewport?.addEventListener("resize", position);
    onCleanup(() => {
      window.removeEventListener("resize", position);
      window.visualViewport?.removeEventListener("resize", position);
    });
  });
  return <div class="mushaf-reading">
    <button type="button" ref={trigger} aria-label="Mushaf reading" title={reading()[2]}
      popovertarget={panelId} aria-expanded={open()} data-reading={reading()[1]}
      onClick={() => {
        setQuery("");
        setExpanded(regions.find(r => r.teachers.some(t => t.readings.some(n => n.id === reading()[1])))!.name);
      }}>
      {reading()[2]} <i class="bi bi-chevron-down" />
    </button>
    <div ref={panel} id={panelId} popover="auto" class="reading-picker" role="dialog"
      aria-label="Choose recitation" on:toggle={() => {
        setOpen(panel.matches(":popover-open"));
        if (open()) input.focus({preventScroll:true});
      }} onKeyDown={e => e.stopPropagation()}>
      <label class="reading-filter">
        <i class="bi bi-funnel" aria-hidden="true" />
        <input ref={input} type="search" dir="auto" aria-label="Filter readings"
          placeholder="Filter by region, teacher or narrator" value={query()}
          onInput={e => setQuery(e.currentTarget.value)} />
      </label>
      <div class="reading-results">
        <Show when={showStandard()}>
          <button type="button" class="reading-standard" aria-pressed={reading()[1] === standard.id}
            onClick={() => choose(standard.id)}>
            <Show when={reading()[1] === standard.id}>✓ </Show>{standard.name}
            <small>Standard</small>
            <span lang="ar" dir="rtl">{standard.arabic}</span>
          </button>
        </Show>
        <Show when={!showStandard() && !results().length}><p role="status">No matching readings</p></Show>
        <For each={results()}>{region => {
          const shown = () => !!key() || expanded() === region.name;
          return <>
            <button type="button" class="reading-region" aria-expanded={shown()}
              onClick={() => {
                setExpanded(key() || !shown() ? region.name : "");
                setQuery("");
              }}>
              {region.name} <span lang="ar" dir="rtl">{region.arabic}</span>
              <i class={'bi bi-chevron-' + (shown() ? 'up' : 'down')} />
            </button>
            <Show when={shown()}>
              <For each={region.teachers}>{teacher =>
                <div role="group" aria-label={teacher.name}>
                  <div class="reading-teacher">{teacher.name}<span lang="ar" dir="rtl">{teacher.arabic}</span></div>
                  <For each={teacher.readings}>{item =>
                    <button type="button" data-narrator={item.id} aria-pressed={reading()[1] === item.id}
                      onClick={() => choose(item.id)}>
                      <Show when={reading()[1] === item.id}>✓ </Show>{item.name}
                      <span lang="ar" dir="rtl">{item.arabic}</span>
                    </button>
                  }</For>
                </div>
              }</For>
            </Show>
          </>;
        }}</For>
      </div>
    </div>
  </div>;
}

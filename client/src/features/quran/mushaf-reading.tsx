import "./mushaf-reading.css";
import { regions, standard } from "../../../../shared/reading-regions";
import { json } from "../../shared/data";
import { createResource, batch, createSignal, createMemo, createEffect, createUniqueId, onCleanup, Show, For } from "solid-js";
import { riwayat, type Riwayah } from "../../../../shared/riwayat";
import { browserStorage } from "../../shared/browser-storage";
import { preferred, rememberPair } from "./mushaf-preference";
import { chooseScript } from "../settings/reader-settings";
import { useQuranAudio } from "./quran-study-audio";

import { editionOf, fields, replaceAddress, useReadingState } from "./reading-state";
export { canonicalizeMushafScript, mushafSearch } from "./reading-state";

export function useReaderScript() {
  const audio = useQuranAudio();
  const { review, field, reading, readingName, edition } = useReadingState();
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
  return { review, field, edition, reading, readingName, select, switchReading };
}

function filterKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\p{M}ʿʾ’'\sـ-]/gu, "");
}

let nameRequest: Promise<Record<string, string>> | undefined;
function loadReadingNames() {
  return nameRequest ??= json("/reader/quran/reading-names").catch(error => {
    nameRequest = undefined;
    throw error;
  });
}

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
  const [names] = createResource(open, () => loadReadingNames());
  const arabic = (key: string, fallback: string) => names.error ? fallback : names()?.[key] ?? fallback;
  const standardName = () => arabic("narrator-hafs", standard.arabic);
  const results = createMemo(() => regions.map(region => ({
    ...region, teachers: region.teachers.map(teacher => ({
      ...teacher, arabic: arabic("reader-" + teacher.readings[0].id, teacher.arabic),
      readings: teacher.readings.map(item => ({ ...item, arabic: arabic("narrator-" + item.id, item.arabic) })),
    })).map(teacher => ({
      ...teacher, readings: matches(region) || matches(teacher)
        ? teacher.readings : teacher.readings.filter(matches),
    })).filter(teacher => teacher.readings.length),
  })).filter(region => region.teachers.length));

  const showStandard = () => matches({ ...standard, arabic: standardName() }) || "standard".includes(key());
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
    <button type="button" ref={trigger} aria-label="Mushaf Qiraat" title={reading()[2]}
      popovertarget={panelId} aria-expanded={open()} data-reading={reading()[1]}
      onClick={() => {
        setQuery("");
        setExpanded(regions.find(r => r.teachers.some(t => t.readings.some(n => n.id === reading()[1])))!.name);
      }}>
      {reading()[2]} <i class="bi bi-chevron-down" />
    </button>
    <div ref={panel} id={panelId} popover="auto" class="reading-picker" role="dialog"
      aria-label="Choose Qiraat" on:toggle={() => {
        setOpen(panel.matches(":popover-open"));
        if (open()) input.focus({preventScroll:true});
      }} onKeyDown={e => e.stopPropagation()}>
      <label class="reading-filter">
        <i class="bi bi-funnel" aria-hidden="true" />
        <input ref={input} type="search" dir="auto" aria-label="Filter Qiraat"
          placeholder="Filter by region, teacher or narrator" value={query()}
          onInput={e => setQuery(e.currentTarget.value)} />
      </label>
      <div class="reading-results">
        <Show when={showStandard()}>
          <button type="button" class="reading-standard" aria-pressed={reading()[1] === standard.id}
            onClick={() => choose(standard.id)}>
            <Show when={reading()[1] === standard.id}>✓ </Show>{standard.name}
            <small>Standard</small>
            <span lang="ar" dir="rtl">{standardName()}</span>
          </button>
        </Show>
        <Show when={!showStandard() && !results().length}><p role="status">No matching Qiraat</p></Show>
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

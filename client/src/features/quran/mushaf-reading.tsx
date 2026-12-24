import "./mushaf-reading.css";
import { ReadingLabel, useReadingCatalog } from "./reading-catalog";
import { editorEnabled } from "../admin/content-editor";
import { Dynamic } from "solid-js/web";
import { batch, createSignal, createMemo, createEffect, createUniqueId, onCleanup, Show, For } from "solid-js";
import { riwayat, type Riwayah } from "../../../../shared/riwayat";
import { FilterSearch } from "../../shared/filter-search";
import { browserStorage } from "../../shared/browser-storage";
import { preferred, rememberPair } from "./mushaf-preference";
import { chooseScript } from "../settings/reader-settings";
import { useQuranAudio } from "./quran-study-audio";

import { editionOf, fields, replaceAddress, useReadingState } from "./reading-state";
export { canonicalizeMushafScript, mushafSearch } from "./reading-state";

export function useReaderScript() {
  const audio = useQuranAudio();
  const { review, field, reading, readingName, narratorName, edition } = useReadingState();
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
  return { review, field, edition, reading, readingName, narratorName, select, switchReading };
}

function filterKey(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/[\p{M}ʿʾ’'\sـ-]/gu, "");
}

export function MushafReading() {
  const { reading, narratorName, switchReading } = useReaderScript();
  const control = () => editorEnabled("reading", "narrator-hafs") ? "div" : "button";
  const panelId = createUniqueId();
  let trigger!: HTMLButtonElement, panel!: HTMLDivElement;
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [expanded, setExpanded] = createSignal("");
  const key = createMemo(() => filterKey(query()));
  const matches = (item: { name: string; arabic: string }) =>
    filterKey(item.name).includes(key()) || filterKey(item.arabic).includes(key());
  const catalog = useReadingCatalog();
  const regions = () => catalog()?.regions ?? [];
  const standard = () => regions().flatMap(r => r.teachers).flatMap(t => t.readings).find(r => r.id === "hafs");
  const results = createMemo(() => regions().map(region => ({
    ...region, teachers: region.teachers.map(teacher => ({
      ...teacher, readings: matches(region) || matches(teacher)
        ? teacher.readings : teacher.readings.filter(matches),
    })).filter(teacher => teacher.readings.length),
  })).filter(region => region.teachers.length));
  const showStandard = () => standard() && (matches(standard()!) || "standard".includes(key()));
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
    <button type="button" ref={trigger} aria-label="Mushaf Qiraat" title={narratorName()}
      popovertarget={panelId} aria-expanded={open()} data-reading={reading()[1]}
      onClick={() => {
        setQuery("");
        setExpanded(regions().find(r => r.teachers.some(t => t.readings.some(n => n.id === reading()[1])))?.key ?? "");
      }}>
      {narratorName()} <i class="bi bi-chevron-down" />
    </button>
    <div ref={panel} id={panelId} popover="auto" class="reading-picker" role="dialog"
      aria-label="Choose Qiraat" on:toggle={() => {
        setOpen(panel.matches(":popover-open"));
        if (open()) panel.querySelector("input")?.focus({preventScroll:true});
      }} onKeyDown={e => e.stopPropagation()}>
      <FilterSearch class="reading-filter" label="Filter Qiraat"
        placeholder="Filter by region, teacher or narrator" value={query()} onChange={setQuery} />
      <div class="reading-results">
        <Show when={open()}>
        <Show when={showStandard()}>
          <Dynamic component={control()} type={control() === "button" ? "button" : undefined} class="reading-standard" aria-pressed={reading()[1] === "hafs"}
            onClick={(e: MouseEvent) => !(e.target as Element).closest(".inline-source") && choose("hafs")}>
            <Show when={reading()[1] === "hafs"}>✓ </Show><ReadingLabel english id={standard()!.key} text={standard()!.name}/>
            <small>Standard</small>
            <span lang="ar" dir="rtl"><ReadingLabel id={standard()!.key} text={standard()!.arabic}/></span>
          </Dynamic>
        </Show>
        <Show when={!showStandard() && !results().length}><p role="status">No matching Qiraat</p></Show>
        <For each={results()}>{region => {
          const shown = () => !!key() || expanded() === region.key;
          return <>
            <Dynamic component={control()} type={control() === "button" ? "button" : undefined} class="reading-region" aria-expanded={shown()}
              onClick={(e: MouseEvent) => {
                if ((e.target as Element).closest(".inline-source")) return;
                setExpanded(key() || !shown() ? region.key : "");
                setQuery("");
              }}>
              <ReadingLabel english id={region.key} text={region.name}/> <span lang="ar" dir="rtl"><ReadingLabel id={region.key} text={region.arabic} /></span>
              <i class={'bi bi-chevron-' + (shown() ? 'up' : 'down')} />
            </Dynamic>
            <Show when={shown()}>
              <For each={region.teachers}>{teacher =>
                <div role="group" aria-label={teacher.name}>
                  <div class="reading-teacher"><ReadingLabel id={teacher.key} text={teacher.name} english/><span lang="ar" dir="rtl"><ReadingLabel id={teacher.key} text={teacher.arabic} /></span></div>
                  <For each={teacher.readings}>{item =>
                    <Dynamic component={control()} type={control() === "button" ? "button" : undefined} data-narrator={item.id} aria-pressed={reading()[1] === item.id}
                      onClick={(e: MouseEvent) => !(e.target as Element).closest(".inline-source") && choose(item.id)}>
                      <Show when={reading()[1] === item.id}>✓ </Show><ReadingLabel english id={item.key} text={item.name}/>
                      <span lang="ar" dir="rtl"><ReadingLabel id={item.key} text={item.arabic} /></span>
                    </Dynamic>
                  }</For>
                </div>
              }</For>
            </Show>
          </>;
        }}</For>
        </Show>
      </div>
    </div>
  </div>;
}

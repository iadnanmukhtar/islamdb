import { For } from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { Icon } from "../../shell/unlocked-shell";
import { useBookPagination } from "../reader/book-pagination";
import { chooseScript, script, scripts } from "../settings/reader-settings";

const modes = [
  ["study", "Study", "/quran:1:1"],
  ["tafsir", "Tafsir", "/quran/tafsir"],
  ["book", "Mushaf", "/quran/page/1"],
  ["eye-slash", "Practice", "/quran/page/1?memorize"],
  ["arrow-repeat", "Mudhakkir", "/quran/review"],
] as const;

export function useQuranModeHref() {
  const loc = useLocation();
  const pagination = useBookPagination();
  const tafsirContents = () => /^\/quran\/tafsir\/[^/]+\/?$/.test(loc.pathname);
  const tafsirLocation = () => pagination?.page()?.tafsirLocation;
  const studyLocation = () => pagination?.page()?.studyLocation;
  return function modeHref(label:string, fallback:string) {
    const mushaf=pagination?.page()?.mushafLocation;
    if(mushaf){
      const page="/quran/page/"+mushaf.page;

      if(label==="Study") return "/quran:"+mushaf.reference;
      if(label==="Tafsir") return "/quran/tafsir/mokhtasar/quran:"+mushaf.reference;
      if (label === "Mushaf" || label === "Practice") {
        const params = new URLSearchParams(mushaf.search);
        for (const key of ["review","reviewRef","reviewRetry","reviewPassageEndPage"]) params.delete(key);
        params.set("ayah", mushaf.reference);
        if (label === "Practice") params.set("memorize", "");
        else params.delete("memorize");
        return page + "?" + params;
      }
      return "/quran/review?ref="+mushaf.reference;
    }
    const study = studyLocation();
    if (study) {
      if (label === "Study") return study.url;
      if (label === "Tafsir") return "/quran/tafsir/mokhtasar/quran:" + study.reference;
      return "/quran/navigate?" + new URLSearchParams({ref: study.reference, mode: label === "Mudhakkir" ? "review" : label === "Practice" ? "memorize" : "mushaf"});
    }
    const passage = tafsirLocation();
    if (!passage && label === "Practice" && /^\/quran\/page\/\d+$/.test(loc.pathname))
      return loc.pathname + "?memorize";
    if (!passage) return tafsirContents() && label === "Tafsir" ? loc.pathname :
      tafsirContents() && label === "Study" ? "/quran/1" : fallback;
    if (label === "Tafsir") return passage.url;
    if (label === "Study") return "/quran:"+passage.reference;
    const mode = label === "Mudhakkir" ? "review" : label === "Practice" ? "memorize" : "mushaf";
    return "/quran/navigate?"+new URLSearchParams({ref:passage.reference,mode});
  }
}

export function QuranReadingModeBar() {
  const loc = useLocation();
  const go = useNavigate();
  const pagination = useBookPagination();
  const modeHref = useQuranModeHref();
  const explicitScript=()=>/^\/quran\/page\//.test(loc.pathname) && new URLSearchParams(loc.search).get("script");
  const scriptFields:Record<string,string>={"indo-pak":"body_indopak",warsh:"body_warsh",uthmani:"body"};
  function selectScript(value:string){
    chooseScript(value);
    if(explicitScript()){
      const params=new URLSearchParams(location.search);
      params.set("script",Object.keys(scriptFields).find(k=>scriptFields[k]===value) || "uthmani");
      go(location.pathname+"?"+params,{replace:true,scroll:false});
    }
  }
  const selected = (label: string) =>
    (!!pagination?.page()?.mushafLocation && label === (new URLSearchParams(loc.search).has("review") || new URLSearchParams(loc.search).has("reviewRef") ? "Mudhakkir" : new URLSearchParams(loc.search).has("memorize") ? "Practice" : "Mushaf")) ||
    (label === "Study" && !!pagination?.page()?.studyLocation) ||
    (label === "Tafsir" && (loc.pathname.startsWith("/quran/tafsir/")));

  return (
    <div class="site-mode-switcher">
      <select aria-label="Quran script" value={scriptFields[explicitScript() || ""] || script()} onChange={e => selectScript(e.currentTarget.value)}>
        <For each={scripts}>{([id, name]) => <option value={id}>{name}</option>}</For>
      </select>
      <select class="quran-reader-mode-picker" aria-label="Reader mode" onChange={e => {
        const destination = e.currentTarget.value;
        e.currentTarget.selectedIndex = 0;
        window.location.assign(destination);
      }}>
        <option value="/quran">Mode</option>
        <For each={modes}>{([, label, url]) =>
          <option selected={selected(label)} value={modeHref(label, url)}>{label}</option>
        }</For>
      </select>
      <For each={modes}>{([icon, label, url]) =>
        <a rel="external" href={modeHref(label, url)} aria-current={selected(label) ? "page" : undefined} aria-label={label}>
          <Icon name={icon} /> <span>{label}</span>
        </a>
      }</For>
    </div>
  );
}

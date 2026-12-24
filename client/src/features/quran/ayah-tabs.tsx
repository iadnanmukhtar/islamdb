import { createEffect, type Signal, createResource, createSignal, createUniqueId, For, Match, Show, Switch } from "solid-js";
import { CountPill } from "../../shared/count-pill";
import { Icon } from "../../shared/icon";
import { load, type Row } from "../../shared/data";
import { AyahQiraat, createQiraat } from "./ayah-qiraat";
import { AyahRecitations } from "./ayah-recitations";
import { StudyEntries } from "./ayah-study";

const tabs = [
  { kind: "similar", label: "Similar ayat", icon: "intersect" },
  { kind: "phrases", label: "Mutashabihat", icon: "subtract" },
  { kind: "qiraat", label: "Qiraat", icon: "headphones" },
] as const;

export function AyahTabs(p: {
  verses: Row[];
  focus?: {ref:string};
  openQiraat?: Signal<boolean>;
  stop?: () => void;
  work?: string;
  versePrefix?: string;
}) {
  const id = createUniqueId();
  const first = () => p.verses[0];
  const rules = createQiraat(() => p.verses);
  const [counts] = createResource(
    () => p.work && p.stop && first()?.num,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/counts").catch(() => undefined),
  );
  const available = () => tabs.filter(({ kind }) => {
    if (kind === "qiraat") return !!p.stop || (!rules.loading && rules()?.length);
    return !counts.loading && Number(counts()?.[kind]) > 0;
  });
  return <Show when={p.verses.map(v => v.num).join(",")} keyed>{_ref => {
    const [selected, setSelected] = createSignal<typeof tabs[number] | undefined>(p.openQiraat?.[0]() ? tabs[2] : undefined);
    function select(tab?: typeof tabs[number]) {
      setSelected(tab);
      p.openQiraat?.[1](tab?.kind === "qiraat");
    }
    createEffect(() => { if (p.focus) select(tabs[2]); });
    return <Show when={available().length > 0}>
      <div class="ayah-tabs">
        <div class="ux-view-selector ux-view-selector-tabs" role="tablist" aria-label="Ayah study">
          <For each={available()}>{(tab, i) =>
            <button class="ux-view-option" type="button" role="tab" id={id + tab.kind}
              aria-selected={selected() === tab} aria-controls={id}
              tabIndex={(selected() ?? available()[0]) === tab ? 0 : -1}
              onClick={() => select(selected() === tab ? undefined : tab)}
              onKeyDown={e => {
                const options = available();
                const n = options.length;
                const next = { ArrowRight: (i()+1)%n, ArrowLeft: (i()+n-1)%n, Home: 0, End: n-1 }[e.key];
                if (next == null) return;
                e.preventDefault();
                e.stopPropagation();
                select(options[next]);
                document.getElementById(id + options[next].kind)?.focus();
              }}>
              <Icon name={tab.icon}/>{tab.label}
              <Show when={counts()?.[tab.kind]}>{count => <CountPill>{count()}</CountPill>}</Show>
            </button>
          }</For>
        </div>
        <div role="tabpanel" id={id} hidden={!selected()} aria-labelledby={selected() && id + selected()!.kind}>
          <Show when={selected()} keyed>{tab =>
            <Switch>
              <Match when={tab.kind === "qiraat"}>
                <Show when={p.stop}>
                  {stop => <AyahRecitations reference={first().num} stop={stop()} focus={p.focus} />}
                </Show>
                <Show when={rules()?.length}>
                  <details class="qiraat-source" open={!p.stop}>
                    <summary>Detailed Qiraat notes</summary>
                    <AyahQiraat surah={first().num.split(":")[0]} items={rules()!} range={p.verses.length > 1}/>
                  </details>
                </Show>
              </Match>
              <Match when={tab.kind === "similar" || tab.kind === "phrases"}>
                <StudyEntries refNum={first().num} kind={tab.kind} label={tab.label}
                  arabic={first().body_ar_alt || first().body} work={p.work} versePrefix={p.versePrefix}/>
              </Match>
            </Switch>
          }</Show>
        </div>
      </div>
    </Show>;
  }}</Show>;
}

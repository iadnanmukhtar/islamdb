import { abrogationRefs } from "../../../../shared/abrogation-refs";
import { onMount, createEffect, type Signal, createResource, createSignal, createUniqueId, For, Match, Show, Switch } from "solid-js";
import { CountPill } from "../../shared/count-pill";
import { Icon } from "../../shared/icon";
import { load, type Row } from "../../shared/data";
import { AyahQiraat, createQiraat } from "./ayah-qiraat";
import { AyahRecitations } from "./ayah-recitations";
import { GharibStudy } from "./gharib";
import { AyahGrammar } from "./ayah-grammar";
import { StudyEntries } from "./ayah-study";

const tabs = [
  { kind: "similar", label: "Similar ayat", icon: "intersect" },
  { kind: "phrases", label: "Mutashabihat", icon: "subtract" },
  { kind: "qiraat", label: "Qiraat", icon: "headphones" },
  { kind: "gharib", label: "Gloss", icon: "book" },
  { kind: "grammar", label: "Grammar", icon: "diagram-3" },
  { kind: "abrogation", label: "Abrogation", icon: "book" },
] as const;

function Abrogation(p: { reference: string }) {
  const [entry] = createResource(() => p.reference,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/abrogation"));
  return <Show when={entry()} fallback="Loading…">{item =>
    <article class="ayah-abrogation" lang="ar" dir="rtl">
      <header><strong class="text-primary">{item().title} · {item().author}</strong>　ص {Number(item().page).toLocaleString("ar-EG")}</header>
      <div innerHTML={item().text}/>
    </article>}
  </Show>;
}

export function AyahTabs(p: {
  verses: Row[];
  focus?: {ref:string};
  openQiraat?: Signal<boolean>;
  stop?: () => void;
  work?: string;
  versePrefix?: string;
}) {
  const id = createUniqueId();
  // Cached Study HTML may predate the local index. Add the tab after hydration.
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  const first = () => p.verses[0];
  const rules = createQiraat(() => p.verses);
  const hasNotes = () => Boolean(rules()?.length);
  const [counts] = createResource(
    () => p.work && p.stop && first()?.num,
    ref => load("/reader/quran/ayah-study/" + ref.replace(":", "/") + "/counts").catch(() => undefined),
  );
  const available = () => tabs.filter(({ kind }) => {
    if (kind === "gharib") return ready() && p.verses.length === 1 && Number(counts()?.gharib) > 0;
    if (kind === "grammar" || kind === "abrogation")
      return ready() && !!p.work && p.verses.length === 1 &&
        (kind === "grammar" ? /^[1-9]\d*:[1-9]\d*$/.test(first().num) : abrogationRefs.has(first().num));
    if (kind === "qiraat") return !!p.stop || (!rules.loading && hasNotes());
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
              <Show when={(tab.kind === "similar" || tab.kind === "phrases") && counts()?.[tab.kind]}>{count => <CountPill>{count()}</CountPill>}</Show>
            </button>
          }</For>
        </div>
        <div role="tabpanel" id={id} hidden={!selected()} aria-labelledby={selected() && id + selected()!.kind}>
          <Show when={selected()} keyed>{tab =>
            <Switch>
              <Match when={tab.kind === "gharib"}>
                <GharibStudy reference={first().num}/>
              </Match>
              <Match when={tab.kind === "grammar"}>
                <AyahGrammar reference={first().num}/>
              </Match>
              <Match when={tab.kind === "abrogation"}>
                <Abrogation reference={first().num}/>
              </Match>
              <Match when={tab.kind === "qiraat"}>
                <Show when={hasNotes()}>
                  <div class="qiraat-source">
                    <AyahQiraat surah={first().num.split(":")[0]} items={rules()!} focus={p.focus} range={p.verses.length > 1}/>
                  </div>
                </Show>
                <Show when={p.stop}>
                  {stop => <AyahRecitations reference={first().num} stop={stop()} focus={p.focus} />}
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

import { createEffect, createSignal, For, onCleanup, onMount, Show, type JSX } from "solid-js";
import { accountEditMode, signedInUser } from "../account/google-sign-in";
import { fetchApi } from "../../shared/data";
import { useReaderScript } from "./mushaf-reading";

const endpoint = "/admin/mushaf-comparison";
const [active,setActive] = createSignal(false);
const admin = () => accountEditMode() && signedInUser()?.admin === true;

export function CompareButton() {
  const [enabled,setEnabled] = createSignal(false);
  createEffect(() => {
    if (!admin()) return;
    let live = true;
    fetchApi(endpoint).then(async response => {
      const allowed = response.ok && (await response.json()).enabled === true;
      if (live) setEnabled(allowed);
    }).catch(()=>{});
    onCleanup(()=>{live=false; setEnabled(false); setActive(false);});
  });
  return <Show when={admin() && enabled()}>
    <button class="mushaf-compare-button" aria-pressed={active()} onClick={()=>setActive(!active())}>
      Compare<span> scan</span>
    </button>
  </Show>;
}

type Scan = {source:string; images:string[]};
function Reference(p:{page:number; sheet:HTMLElement}) {
  const { reading, readingName, edition } = useReaderScript();
  const [near,setNear] = createSignal(false);
  const [scan,setScan] = createSignal<Scan>();
  const [failed,setFailed] = createSignal(false);
  const [attempt,retry] = createSignal(0);
  let area!:HTMLDivElement;
  onMount(()=>{
    const observer = new IntersectionObserver(([entry])=>setNear(entry.isIntersecting),{rootMargin:"500px"});
    observer.observe(p.sheet);
    const resize = new ResizeObserver(()=>{
      const lines = p.sheet.querySelectorAll(".quran-mushaf-line");
      if (!lines.length) return;
      const top = lines[0].getBoundingClientRect().top;
      area.style.marginTop = (top-p.sheet.getBoundingClientRect().top)+"px";
      area.style.height = (lines[lines.length-1].getBoundingClientRect().bottom-top)+"px";
    });
    resize.observe(p.sheet);
    onCleanup(()=>{observer.disconnect();resize.disconnect();});
  });
  createEffect(()=>{
    attempt();
    setScan(undefined);
    setFailed(false);
    if (!near()) return;
    let live = true;
    onCleanup(()=>{live=false;});
    fetchApi(endpoint+"/"+reading()[1]+"/"+p.page).then(async response=>{
      if (!response.ok) throw Error();
      const data = await response.json();
      if (data.images?.length !== 3) throw Error();
      if (live) setScan(data);
    }).catch(()=>{if(live) setFailed(true);});
  });
  const label = () => readingName() + " · " + p.page;
  return <>
    <div class="comparison-title">{edition()==="uthmani" ? "Digital Khatt" : edition()==="warsh" ? "Warsh" : "Indo-Pak"} <span>{p.page}</span></div>
    <div class="comparison-title">{scan()?.source ?? "Reference"} · {label()}</div>
    <aside class="comparison-reference" aria-label={"Reference scan "+label()}>
      <div ref={area} class="comparison-area">
        <Show when={!failed()} fallback={<div role="alert">Matching scan unavailable. <button onClick={()=>retry(n=>n+1)}>Retry</button></div>}>
          <Show when={scan()} keyed fallback={<span role="status">Loading scan…</span>}>
            {data=>
              <div class="comparison-images" role="img" aria-label={label()}>
                <For each={data.images}>{url=><img alt="" referrerPolicy="no-referrer" src={url} onError={()=>setFailed(true)} />}</For>
              </div>}
          </Show>
        </Show>
      </div>
    </aside>
  </>;
}

export function ComparisonPage(p:{page:number; practice:boolean; children:JSX.Element}) {
  let container!:HTMLDivElement;
  const show = () => !p.practice && active() && admin();
  return <div ref={container} class={show() ? "comparison-page" : "comparison-off"}>
    {p.children}
    <Show when={show()}><Reference page={p.page} sheet={container.querySelector("article")!} /></Show>
  </div>;
}

import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import type shell from "../../../shared/cache-policy/reader-shell.json";
import { promptGoogleSignIn } from "../features/account/google-sign-in";
import { browserStorage } from "../shared/browser-storage";
import { auth } from "../shared/data";

const aliases: Record<string, string> = {
  Practice: "memorization hifz",
  "Mudhakkir review": "memorization hifz revision",
  "Study by passage": "ayah verse",
  "Quran Dictionary": "words roots gharib",
  "Sharḥ": "sharh commentary explanations",
};

export function AppsLauncher(props: {
  groups: typeof shell.menu;
  href: (label: string, url: string) => string;
  current: (url: string) => boolean;
  mode: (url: string) => string | undefined;
}) {
  let drawer!: HTMLElement, close!: HTMLButtonElement;
  const [owner, setOwner] = createSignal("");
  const [pins, setPins] = createSignal<string[]>([]);
  const [editing, setEditing] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const filter = () => query().trim().toLowerCase();
  const key = () => "islamdb-apps:" + (owner() || "guest");
  const groups = createMemo(() => props.groups.map(({group, items}) => ({
    group, items: items.filter(([label]) => owner() || !["Profile", "My Notebook"].includes(label)),
  })));
  const apps = createMemo(() => groups().flatMap(g => g.items));
  const pinned = createMemo(() => pins().flatMap(url => apps().filter(item => item[1] === url)));
  const results = createMemo(() => groups().map(({group, items}) => ({
    group, items: items.filter(([label, url]) =>
      (editing() || filter() || !pins().includes(url)) &&
      [group, label, aliases[label]].join(" ").toLowerCase().includes(filter())),
  })).filter(g => g.items.length));

  onMount(() => {
    function open() {
      setOwner(auth()?.uid || "");
      setEditing(false);
      setQuery("");
      drawer.querySelector(".offcanvas-body")!.scrollTop = 0;
      let urls = ["/quran/page", owner() ? "/notebook" : "/bookmarks", "/quran/review"];
      try {
        const saved = JSON.parse(browserStorage("localStorage")?.getItem(key()) || "null");
        if (Array.isArray(saved)) urls = saved;
      } catch { /* Use defaults when storage is unavailable. */ }
      setPins([...new Set(urls)].filter(url => apps().some(item => item[1] === url)).slice(0, 6));
    }
    drawer.addEventListener("show.bs.offcanvas", open);
    onCleanup(() => drawer.removeEventListener("show.bs.offcanvas", open));
  });
  function toggle(url: string) {
    const next = pins().includes(url) ? pins().filter(pin => pin !== url) : [...pins(), url];
    if (next.length > 6) return;
    setPins(next);
    try { browserStorage("localStorage")?.setItem(key(), JSON.stringify(next)); }
    catch { /* Pins remain usable while the drawer is open. */ }
  }
  function grid(items: string[][]) {
    return <ul class="ux-menu-list">
      <For each={items}>{([label, url, icon]) => {
        const selected = () => pins().includes(url);
        const content = () => <>
          {icon.endsWith(".svg")
            ? <img class="app-menu-icon app-menu-icon-img" src={"/static/img/" + icon} alt="" />
            : <i class={"app-menu-icon bi bi-" + icon} aria-hidden="true" />}
          <span>{label}</span>
        </>;
        return <li>
          <Show when={editing()} fallback={
            <a href={props.href(label, url)} rel={props.mode(url) ? "external" : undefined}
              aria-current={props.current(url) ? "page" : undefined}
              onClick={e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) close.click(); }}>
              {content()}
            </a>
          }>
            <button type="button" class="dropdown-item" aria-pressed={selected()}
              disabled={!selected() && pins().length >= 6} onClick={() => toggle(url)}>
              {content()}
              <Show when={selected()}><small>{pins().indexOf(url) + 1}</small></Show>
            </button>
          </Show>
        </li>;
      }}</For>
    </ul>;
  }
  return <nav ref={drawer} id="offcanvas-topnav" class="offcanvas offcanvas-start" tabindex="-1" aria-labelledby="menu-title">
    <div class="offcanvas-header">
      <h5 id="menu-title" class="offcanvas-title fs-4">Apps</h5>
      <button type="button" class="btn-close" ref={close} aria-label="Close menu" data-bs-dismiss="offcanvas" />
    </div>
    <div class="offcanvas-body">
      <div class="apps-tools">
        <input type="search" class="form-control" placeholder="Find a tool…" aria-label="Find a tool"
          value={query()} onInput={e => setQuery(e.currentTarget.value)} />
        <button type="button" class="btn ux-pill" onClick={() => { setEditing(!editing()); setQuery(""); }}>
          {editing() ? "Done" : "Edit pins"}
        </button>
      </div>
      <Show when={editing()}><p class="mt-2 mb-0">Select up to six apps in order. Tap again to unpin.</p></Show>
      <Show when={!editing() && !filter() && pinned().length}>
        <section class="apps-pinned"><h2>Pinned</h2>{grid(pinned())}</section>
      </Show>
      <For each={results()} fallback={<p class="mt-3" role="status">No matching tools.</p>}>
        {group => <section class="ux-menu-group"><h2>{group.group}</h2>{grid(group.items)}</section>}
      </For>
      <Show when={!owner() && !filter() && !editing()}>
        <button type="button" class="btn ux-pill" data-bs-dismiss="offcanvas" onClick={() =>
          drawer.addEventListener("hidden.bs.offcanvas", promptGoogleSignIn, { once: true })}>
          Sign in with Google
        </button>
      </Show>
    </div>
  </nav>;
}

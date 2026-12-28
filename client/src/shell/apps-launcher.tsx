import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import type shell from "../../../shared/cache-policy/reader-shell.json";
import { onSessionReady, promptGoogleSignIn } from "../features/account/google-sign-in";
import { browserStorage, sessionKey } from "../shared/browser-storage";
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
  const currentOwner = () => auth()?.uid || "";
  const key = () => "islamdb-apps:" + (owner() || "guest");
  const temporaryPins = new Map<string, string[]>();
  const groups = createMemo(() => props.groups.map(({group, items}) => ({
    group, items: items.filter(([label]) => owner() || !["Profile", "My Notebook"].includes(label)),
  })));
  const apps = createMemo(() => new Map(groups().flatMap(g => g.items).map(item => [item[1], item])));
  const pinned = createMemo(() => pins().map(url => apps().get(url)).filter(item => item !== undefined));
  const results = createMemo(() => groups().map(({group, items}) => ({
    group, items: items.filter(([label, url]) =>
      (editing() || filter() || !pins().includes(url)) &&
      [group, label, aliases[label]].join(" ").toLowerCase().includes(filter())),
  })).filter(g => g.items.length));

  function readPins() {
    let urls = temporaryPins.get(key());
    if (!urls) {
      try {
        const saved = JSON.parse(browserStorage("localStorage")?.getItem(key()) || "null");
        if (Array.isArray(saved)) urls = saved;
      } catch { /* Use defaults when storage is unavailable. */ }
    }
    urls ??= ["/quran/page", owner() ? "/notebook" : "/bookmarks", "/quran/review"];
    return [...new Set(urls)].filter(url => apps().has(url));
  }
  function reset() {
    setOwner(currentOwner());
    setEditing(false);
    setQuery("");
    drawer.querySelector(".offcanvas-body")!.scrollTop = 0;
    setPins(readPins());
  }
  onSessionReady(() => {
    if (drawer.classList.contains("show") && currentOwner() !== owner()) reset();
  });
  onMount(() => {
    function sync(event: StorageEvent) {
      if (event.key !== null && event.key !== sessionKey && event.key !== key()) return;
      if (event.key === null) temporaryPins.clear();
      else if (event.key === key()) temporaryPins.delete(key());
      if (currentOwner() !== owner()) reset();
      else setPins(readPins());
    }
    drawer.addEventListener("show.bs.offcanvas", reset);
    window.addEventListener("storage", sync);
    onCleanup(() => {
      drawer.removeEventListener("show.bs.offcanvas", reset);
      window.removeEventListener("storage", sync);
    });
  });
  function toggle(url: string) {
    if (currentOwner() !== owner()) return reset();
    // Apply the visible button's intent to the latest list, even before a storage event arrives.
    const latest = readPins();
    const removing = pins().includes(url);
    if (latest.includes(url) !== removing) return setPins(latest);
    const next = removing ? latest.filter(pin => pin !== url) : [...latest, url];
    setPins(next);
    temporaryPins.set(key(), next);
    try {
      const storage = browserStorage("localStorage");
      if (storage) {
        storage.setItem(key(), JSON.stringify(next));
        temporaryPins.delete(key());
      }
    } catch { /* Keep the in-memory list for this page. */ }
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
            <button type="button" class="dropdown-item" aria-pressed={selected()} onClick={() => toggle(url)}>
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
        <button type="button" class="btn ux-pill" onClick={() => { if (editing()) setQuery(""); setEditing(!editing()); }}>
          {editing() ? "Done" : "Edit pins"}
        </button>
      </div>
      <Show when={editing()}><p class="mt-2 mb-0">Select apps in the order you want them pinned. Tap again to unpin.</p></Show>
      <Show when={!editing() && !filter() && pinned().length}>
        <section class="apps-pinned" classList={{compact: pinned().length > 3}}><h2>Pinned</h2>{grid(pinned())}</section>
      </Show>
      <For each={results()} fallback={<Show when={filter()}><p class="mt-3" role="status">No matching tools.</p></Show>}>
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

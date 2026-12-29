import { useLocation } from "@solidjs/router";
import { PageMetadata } from "../../shared/page-metadata";
import { isNotebookApp, notebookPath } from "../../shared/notebook-path";
import { AdsSuppressed } from "../../shared/below-content-ad";
import { createContext, createEffect, createSignal, onCleanup, onMount, Show, untrack, useContext, type ParentProps } from "solid-js";
import { auth, sessionKey, type Row } from "../../shared/data";
import { browserStorage } from "../../shared/browser-storage";
import { signedInUser } from "../account/google-sign-in";
import Notebook from "./notebook";
import { onSyncOpportunity } from "./notebook-sync";
import { NoteDock } from "./note-dock";

export type FloatingMode = "mini" | "minimized";
export type NoteRequest = { source: Row; restore?: boolean };
type Windows = { owner: string; keys: string[]; mini?: string };
const storageKey = "islamdb-floating-note";
const Host = createContext<{
  mount: (element: HTMLElement | undefined) => void;
  open: (request: NoteRequest) => void;
}>();

const account = () => auth()?.uid || "device";

function readWindows(): Windows | undefined {
  try {
    const raw = browserStorage("sessionStorage")?.getItem(storageKey);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.owner !== account()) return;
    // Upgrade a tab that was opened before multiple minimized notes were supported.
    const keys = saved.keys ?? [saved.key];
    if (!Array.isArray(keys) || !keys.every(key => typeof key === "string" && key)) return;
    const mini = saved.mode === "mini" ? saved.key : saved.mini;
    return {owner:saved.owner, keys:[...new Set<string>(keys)], mini:keys.includes(mini) ? mini : undefined};
  } catch { return; }
}

export function NoteHost(props: ParentProps) {
  // Keep pending edits syncing when a reading dialog closes. The marker is
  // only a startup hint for other reader pages. IndexedDB owns the drafts.
  const [syncing, setSyncing] = createSignal<string>();
  const pendingKey = (uid: string) => "notebook-pending:" + uid;
  function pending(uid: string, value: boolean) {
    if (!uid || uid === "device" || uid !== auth()?.uid) return;
    const next = value ? uid : undefined;
    if (untrack(syncing) === next) return;
    setSyncing(next);
    try {
      const storage = browserStorage("localStorage");
      if (value) storage?.setItem(pendingKey(uid), "1");
      else storage?.removeItem(pendingKey(uid));
    } catch { /* Opening Notebook still checks IndexedDB directly. */ }
  }
  const [landing, mount] = createSignal<HTMLElement>();
  const [request, open] = createSignal<NoteRequest>();
  const [active, setActive] = createSignal<false | "visible" | "minimized">(false);
  const [windows, setWindows] = createSignal<Windows>();
  // New, unedited source notes may not have a database row yet.
  const drafts = new Map<string, Row>();
  function persist(next?: Windows) {
    if (!next?.keys.length) next = undefined;
    setWindows(next);
    for (const key of drafts.keys()) if (!next?.keys.includes(key)) drafts.delete(key);
    try {
      const storage = browserStorage("sessionStorage");
      if (next) storage?.setItem(storageKey, JSON.stringify(next));
      else storage?.removeItem(storageKey);
    } catch { /* The in-memory dock remains available without session storage. */ }
  }
  function remember(owner: string, key?: string, mode?: FloatingMode, note?: Row) {
    if (!key || owner !== account()) return;
    const previous = windows();
    const keys = previous?.owner === owner ? previous.keys : [];
    if (mode) {
      if (note) drafts.set(key, note);
      persist({owner, keys:keys.includes(key) ? keys : [...keys,key], mini:mode === "mini" ? key : undefined});
    } else {
      // Closing the visible editor must not clear the other minimized notes.
      persist({owner, keys: keys.filter(id => id !== key)});
    }
  }
  function restore(key: string) {
    const saved = windows();
    if (!saved || saved.owner !== account()) return persist();
    if (saved.keys.includes(key)) open({source:drafts.get(key) ?? {source_key:key}, restore:true});
  }
  function checkAccount() {
    if (syncing() && syncing() !== account()) setSyncing(undefined);
    if (windows() && windows()?.owner !== account()) persist();
  }
  onMount(() => {
    if (isNotebookApp(location.pathname)) return;
    // A different tab may have saved offline edits and closed since page load.
    function resumePending() {
      if (syncing() || landing() || active()) return;
      const uid = auth()?.uid;
      if (uid && browserStorage("localStorage")?.getItem(pendingKey(uid))) setSyncing(uid);
    }
    resumePending();
    const saved = readWindows();
    if (saved?.mini && location.search && notebookPath.test(location.pathname)) saved.mini = undefined;
    persist(saved);
    if (saved?.mini) restore(saved.mini);
    const changed = (event: StorageEvent) => {
      if (!event.key || event.key === sessionKey) checkAccount();
    };
    window.addEventListener("storage", changed);
    onSyncOpportunity(resumePending);
    onCleanup(() => window.removeEventListener("storage", changed));
  });
  createEffect(() => { signedInUser(); checkAccount(); });
  return <Host.Provider value={{mount, open}}>
    <AdsSuppressed.Provider value={() => !!landing() || active() === "visible" || !!request()}>
      {props.children}
    </AdsSuppressed.Provider>
    <Show when={windows()}>{saved =>
      <NoteDock owner={saved().owner} keys={saved().keys} mini={saved().mini}
        drafts={drafts} restore={restore} />
    }</Show>
    <Show when={landing() || request() || active() || syncing()}>
      <Notebook landing={landing()} request={request()} consume={() => open(undefined)}
        active={setActive} remember={remember} pending={pending} />
    </Show>
  </Host.Provider>;
}

export function NotebookPage() {
  const host = useNoteHost();
  let target!: HTMLDivElement;
  onMount(() => {
    host.mount(target);
    onCleanup(() => host.mount(undefined));
  });
  const loc = useLocation();
  const app = () => isNotebookApp(loc.pathname);
  return <>
    <PageMetadata title={app() ? "Notebook" : "My notebook"} browserBrand={app() ? "" : undefined}
      description="Your private reading notes" robots="noindex,nofollow" />
    <div class="notebook-page" ref={target} />
  </>;
}

export function useNoteHost() {
  return useContext(Host)!;
}

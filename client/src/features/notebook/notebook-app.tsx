import { createEffect, createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { browserStorage } from "../../shared/browser-storage";
import { HelpLink } from "../../shared/help-link";
import { IconButton } from "../../shared/icon-button";
import { isNotebookApp, notebookAppHref, notebookBase, notebookPath } from "../../shared/notebook-path";
import { notebookOrder } from "./note-search";
import type { Row } from "../../shared/data";
import "./notebook-app.css";

const lastKey = (owner: string) => "notebook-last-note:" + owner;

export function rememberNote(owner: string, key: string) {
  try { browserStorage("localStorage")?.setItem(lastKey(owner), key); }
  catch { /* Storage may be full. The note itself is saved in IndexedDB. */ }
}

export function lastNote(owner: string, notes: Row[]) {
  const key = browserStorage("localStorage")?.getItem(lastKey(owner));
  return notes.find(note => note.source_key === key) ||
    notes.reduce<Row | undefined>((latest, note) =>
      !latest || notebookOrder(note, latest) < 0 ? note : latest, undefined);
}

export function NotebookBrand() {
  return <div class="notebook-brand">
    <img src="/static/img/notebook.svg" alt="" width="32" height="32" />Notebook
  </div>;
}

interface InstallEvent extends Event {
  prompt(): Promise<{outcome: "accepted" | "dismissed"}>;
}

type RelatedApp = {platform: string; id?: string; url?: string};
type InstallNavigator = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<RelatedApp[]>;
};

export function createNotebookInstall() {
  const route = useLocation();
  const [visible, setVisible] = createSignal(false);
  const [ready, setReady] = createSignal(false);
  const [prompt, setPrompt] = createSignal<InstallEvent>();
  const dismissalKey = () => notebookBase(route.pathname) === "/notebook"
    ? "notebook_install_dismissed" : "quran_notebook_install_dismissed";
  let channel: BroadcastChannel | undefined;
  let dismissed = false;
  function hideSuggestion() {
    dismissed = true;
    setVisible(false);
    setPrompt(undefined);
  }
  function dismiss() {
    hideSuggestion();
    // Without an expiry the browser owns the lifetime across tabs and windows.
    try { document.cookie = dismissalKey() + "=1; Path=/; SameSite=Lax"; }
    catch { /* The prompt still closes when cookies are unavailable. */ }
    channel?.postMessage("dismiss");
  }
  // The note host can stay mounted when navigating between reader pages.
  createEffect(() => {
    const path = route.pathname;
    setVisible(false);
    setPrompt(undefined);
    if (!notebookPath.test(path)) return;
    const base = notebookBase(path);
    const key = "notebook-installed:" + base;
    const nav = navigator as InstallNavigator;
    const browser = matchMedia("(display-mode: browser)");
    const standalone = matchMedia("(display-mode: standalone)");
    const store = browserStorage("localStorage");
    let installed = false, revision = 0;
    dismissed = false;
    const cookie = dismissalKey() + "=1";
    const checkDismissal = () => {
      try { if (document.cookie.split(/;\s*/).includes(cookie)) hideSuggestion(); }
      catch { /* Cookies may be blocked. */ }
    };
    try {
      channel = new BroadcastChannel(dismissalKey());
      channel.onmessage = event => { if (event.data === "dismiss") hideSuggestion(); };
    } catch { /* Recheck the cookie on focus in browsers without channels. */ }
    checkDismissal();
    try { installed = store?.getItem(key) === "1"; }
    catch { /* Detection still works without persistent storage. */ }
    const display = () => setVisible(browser.matches && !nav.standalone && !installed && !dismissed);
    function update(value: boolean) {
      revision++;
      installed = value;
      if (value) setPrompt(undefined);
      display();
    }
    function remember(value: boolean) {
      update(value);
      try {
        if (value) store?.setItem(key,"1");
        else store?.removeItem(key);
      } catch { /* The current page still knows the install state. */ }
    }
    const confirmed = () => remember(true);
    const mode = () => {
      if (standalone.matches || nav.standalone) confirmed();
      else display();
    };
    const capture = (e: Event) => {
      // A fresh install offer also clears a stale marker after uninstall.
      remember(false);
      if (!isNotebookApp(path) || dismissed) return;
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const changed = (e: StorageEvent) => {
      if (e.key !== key) return;
      update(e.newValue === "1");
    };
    async function detect() {
      if (standalone.matches || nav.standalone) return confirmed();
      if (!nav.getInstalledRelatedApps) return display();
      const current = ++revision;
      try {
        const apps = await nav.getInstalledRelatedApps();
        if (current !== revision) return;
        const matches = (value: string | undefined, suffix: string) =>
          value === base + suffix || value === location.origin + base + suffix;
        if (apps.some(item => item.platform === "webapp" &&
          (matches(item.id,"/app") || matches(item.url,"/manifest.webmanifest")))) return confirmed();
      } catch { /* Some browsers restrict detection. Keep any previous confirmation. */ }
      if (current === revision) display();
    }
    // An installation elsewhere may not dispatch appinstalled in this window.
    function resume() {
      if (document.hidden) return;
      checkDismissal();
      if (!dismissed && !installed) void detect();
    }
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    browser.addEventListener("change", mode);
    standalone.addEventListener("change", mode);
    window.addEventListener("storage", changed);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", confirmed);
    void detect();
    onCleanup(() => {
      revision++;
      channel?.close();
      channel = undefined;
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
      browser.removeEventListener("change", mode);
      standalone.removeEventListener("change", mode);
      window.removeEventListener("storage", changed);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", confirmed);
    });
  });
  async function install() {
    const event = prompt();
    setPrompt(undefined);
    if (!event) return;
    try { if ((await event.prompt()).outcome === "accepted") dismiss(); }
    catch { /* Fall back to the installation guide. */ }
  }
  return {show: () => ready() && visible(), ready, setReady, prompt, install, dismiss};
}

export type NotebookInstall = ReturnType<typeof createNotebookInstall>;

export function NotebookInstallBanner(p: {install: NotebookInstall}) {
  return <Show when={p.install.show()}>
    <div class="notebook-install-banner">
      <span>Write offline<span class="d-none d-sm-inline"> in a separate window</span></span>
      <Show when={p.install.prompt()} fallback={
        <HelpLink guide="notebook" section="install-notebook" label="Install Notebook" text />
      }>
        <button type="button" onClick={p.install.install}>Install Notebook</button>
      </Show>
      <IconButton icon="x-lg" class="notebook-install-close" label="Dismiss install banner for this session" onClick={p.install.dismiss} />
    </div>
  </Show>;
}

export function NotebookAppCard(p: {install: NotebookInstall}) {
  const location = useLocation();
  return <Show when={p.install.show()}>
    <div class="notebook-app-card mb-3">
      <img src="/static/img/notebook.svg" alt="" width="40" height="40" />
      <div>
        <strong>Use Notebook as an app</strong>
        <div class="small">
          Write offline in a separate window.{" "}
          <HelpLink guide="notebook" section="install-notebook" label="How to install" text />
        </div>
      </div>
      <a class="ux-secondary-action" href={notebookAppHref(location.pathname)}
        target="_blank" rel="noopener">Open app</a>
      <IconButton class="notebook-app-dismiss" icon="x-lg" label="Dismiss Notebook app highlight for this session"
        onClick={p.install.dismiss} />
    </div>
  </Show>;
}

export function useNotebookLinks() {
  // Preserve the editor for reading links, including links in rendered Markdown.
  // Wiki links and local footnotes keep their own in-note navigation.
  onMount(() => {
    function readingLink(event: MouseEvent) {
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download") || link.hasAttribute("data-notebook-wiki") ||
          link.getAttribute("href")?.startsWith("#") || !/^https?:$/.test(link.protocol)) return;
      link.target = "_blank";
      link.relList.add("noopener");
    }
    document.addEventListener("click", readingLink, true);
    onCleanup(() => document.removeEventListener("click", readingLink, true));
  });
}

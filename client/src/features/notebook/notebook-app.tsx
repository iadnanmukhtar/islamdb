import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { browserStorage } from "../../shared/browser-storage";
import { HelpLink } from "../../shared/help-link";
import { IconButton } from "../../shared/icon-button";
import { notebookBase } from "../../shared/notebook-path";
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

export function createNotebookInstall(app: boolean) {
  const key = app ? "hadithdb:notebookBannerDismissed" : "hadithdb:notebookAppCardDismissed";
  const [visible, setVisible] = createSignal(false);
  const [ready, setReady] = createSignal(false);
  const [prompt, setPrompt] = createSignal<InstallEvent>();
  function dismiss() {
    setVisible(false);
    try { browserStorage("sessionStorage")?.setItem(key, "1"); }
    catch { /* The prompt still closes when storage is unavailable. */ }
  }
  onMount(() => {
    const browser = matchMedia("(display-mode: browser)");
    if (!browser.matches || (navigator as Navigator & {standalone?: boolean}).standalone) return;
    try { if (browserStorage("sessionStorage")?.getItem(key) === "1") return; }
    catch { /* Session storage is optional. */ }
    setVisible(true);
    const capture = (e: Event) => {
      if (!app || !visible()) return;
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const hide = () => setVisible(false);
    browser.addEventListener("change", hide);
    window.addEventListener("beforeinstallprompt", capture);
    window.addEventListener("appinstalled", dismiss);
    onCleanup(() => {
      browser.removeEventListener("change", hide);
      window.removeEventListener("beforeinstallprompt", capture);
      window.removeEventListener("appinstalled", dismiss);
    });
  });
  async function install() {
    const event = prompt();
    setPrompt(undefined);
    if (!event) return;
    try { if ((await event.prompt()).outcome === "accepted") dismiss(); }
    catch { /* Fall back to the installation guide. */ }
  }
  return {show: () => ready() && visible(), setReady, prompt, install, dismiss};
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
      <a class="ux-secondary-action" href={notebookBase(location.pathname) + "/app"}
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

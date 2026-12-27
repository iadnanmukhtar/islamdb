import { onCleanup, onMount } from "solid-js";
import { browserStorage } from "../../shared/browser-storage";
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

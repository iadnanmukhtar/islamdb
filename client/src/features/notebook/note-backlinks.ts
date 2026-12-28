import { linksToNote, normalizeNoteTitle } from "../../../../shared/notebook-links";
import type { Row } from "../../shared/data";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { renderNoteFragment } from "./note-renderer";

function targets(note: Row) {
  if (!/\[\[|notebook/i.test(note.markdown || note.html || "")) return [];
  const template = document.createElement("template");
  template.innerHTML = note.html || renderNoteFragment(splitNoteFrontmatter(note.markdown || "").body);
  return [...template.content.querySelectorAll("a[href]")].map(anchor => ({
    href: anchor.getAttribute("href")!,
    wiki: anchor.getAttribute("data-notebook-wiki"),
  }));
}

// Dexie emits a fresh array on every local save. Keep parsed links for unchanged
// rows in this editor only, and drop deleted rows and the active draft.
export function createBacklinks() {
  type Entry = {markdown: string; html?: string; links: ReturnType<typeof targets>};
  let cache = new Map<string, Entry>();
  return (notes: Row[], key: string, name: string) => {
    const title = normalizeNoteTitle(name);
    const unique = notes.some(n => n.source_key !== key && normalizeNoteTitle(n.title) === title) ? "" : name;
    const next = new Map<string, Entry>();
    const matches = notes.filter(note => {
      if (note.source_key === key) return false;
      const {source_key, markdown, html} = note;
      let entry = cache.get(source_key);
      if (!entry || entry.markdown !== markdown || entry.html !== html)
        entry = {markdown, html, links: targets(note)};
      next.set(source_key, entry);
      return entry.links.some(link => linksToNote(link.href, link.wiki, key, unique, location.origin));
    });
    cache = next;
    return matches.sort((a,b) => (a.title || a.source_title || "").localeCompare(b.title || b.source_title || ""));
  };
}

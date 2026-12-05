import { renderNoteDiagrams } from "./note-diagrams";
import { hydrateNoteMedia } from "./note-media";
import type { Row } from "../../shared/data";
import { html } from "../../shared/text";
import { printReading } from "../reader/print-reading";
import { notebookJson } from "./notebook-request";
import markdownStyles from "./markdown-content.css?raw";
import inlineCodeStyles from "../../shared/markdown-inline-code.css?raw";
import subtextStyles from "../../shared/markdown-subtext.css?raw";
import tableStyles from "../../shared/markdown-tables.css?raw";
import printStyles from "./note-print.css?raw";

export async function printNote(note: Row, markdown: string, current: () => boolean) {
  // A cached private preview can contain a TOC derived from hidden headings.
  // Regenerate from source whenever the note includes a private drafting block.
  const cached = !markdown.includes("%%") && note.html;
  let rendered: string;
  if (!navigator.onLine && cached) rendered = cached;
  else {
    try { rendered = (await notebookJson("/notebook/print", "POST", {markdown})).html; }
    catch (error) {
      if (!cached) throw error;
      rendered = cached;
    }
  }
  if (!current()) return;
  if (typeof rendered !== "string") throw Error("Couldn’t prepare the formatted note for printing.");
  const article = document.createElement("article");
  article.className = "notebook-print-body notebook-markdown community-reading-body prose";
  article.dir = "auto";
  article.innerHTML = html(rendered, true, true, true);
  article.querySelectorAll("button,.footnote-backref,.notebook-hidden-text").forEach(node => node.remove());
  article.querySelectorAll("details").forEach(details => details.open = true);
  // The preview stays mounted. Give PDF destinations their own document IDs.
  const targets = new Map<string, string>();
  for (const target of article.querySelectorAll("[id]")) {
    const id = target.id;
    target.id = "notebook-print-" + id;
    targets.set(id, target.id);
  }
  for (const link of article.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')) {
    const id = targets.get(link.getAttribute("href")!.slice(1));
    if (id) link.setAttribute("href", "#" + id);
  }
  const media = hydrateNoteMedia(article);
  try {
    await Promise.all([media.ready, renderNoteDiagrams(article)]);
    await printReading(article, note.title || note.source_title || "Untitled note", [markdownStyles, inlineCodeStyles, subtextStyles, tableStyles, printStyles].join("\n"), current);
  } finally { media.destroy(); }
}

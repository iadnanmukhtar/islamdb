import { readerApiPath } from "../../shared/reader-api-path";
import JSZip from "jszip";
import sanitize from "sanitize-html";

export async function openPublication(alias: string, signal: AbortSignal) {
  const response = await fetch(readerApiPath("/books/" + encodeURIComponent(alias) + "/download.epub"), {signal});
  if (!response.ok) throw Error("Unable to download this EPUB.");
  const archive = await JSZip.loadAsync(await response.arrayBuffer());
  const parser = new DOMParser();
  async function document(path: string) {
    const file = archive.file("book/" + path);
    if (!file) throw Error("Missing EPUB chapter.");
    return parser.parseFromString(await file.async("string"), "application/xhtml+xml");
  }
  const contents = await document("nav.xhtml");
  const pages: {id:string; file:string; chapter:string}[] = [];
  const chapters: {title:string; index:number}[] = [];
  let previousGroup: string | null = null;
  for (const link of contents.querySelectorAll("nav a")) {
    const file = link.getAttribute("href")!;
    const group = link.getAttribute("data-chapter") ?? file;
    const title = link.textContent || "";
    if (group !== previousGroup) chapters.push({title, index:pages.length});
    previousGroup = group;
    for (const id of (link.getAttribute("data-items") || "").split(" ").filter(Boolean))
      pages.push({id, file, chapter:title});
  }
  if (!pages.length) throw Error("This EPUB has no readable pages.");
  // Keep only the current spread's chapters decompressed.
  const documents = new Map<string,Promise<Document>>();
  async function spread(offset: number, width: number) {
    const visible = pages.slice(offset, offset + width);
    for (const key of documents.keys()) if (!visible.some(p => p.file === key)) documents.delete(key);
    return Promise.all(visible.map(async page => {
      let chapter = documents.get(page.file);
      if (!chapter) documents.set(page.file, chapter = document(page.file));
      const article = (await chapter).getElementById(page.id);
      if (!article) throw Error("Unable to locate this passage.");
      const body = article.cloneNode(true) as Element;
      const ref = body.querySelector("h2 > a");
      // The downloadable book has absolute public links. In the web reader
      // the reference should follow the user's current site and environment.
      if (ref) ref.setAttribute("href", new URL(ref.getAttribute("href")!).pathname);
      for (const link of body.querySelectorAll('a[role="doc-noteref"]')) link.classList.add("footnote-ref");
      for (const link of body.querySelectorAll('a[role="doc-backlink"]')) link.classList.add("footnote-backref");
      return {...page, label:ref?.textContent || page.chapter, html:sanitize(body.innerHTML, {
        allowedTags:[...sanitize.defaults.allowedTags, "h1", "h2"],
        allowedClasses:{span:["quran-ayah"],a:["footnote-ref", "footnote-backref"]},
        allowedAttributes:{span:["class"], a:["class","href","id","role","aria-label","epub:type"], aside:["id","role","epub:type"], "*":["lang","dir"]},
      })};
    }));
  }
  return {pages, chapters, spread, title:contents.querySelector("h1")?.textContent || alias};
}

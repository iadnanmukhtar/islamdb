import { auth, accountHeaders } from "../../shared/data";
import { khattabAlias } from "../../../../shared/quran-translation";
import { textColorStyles } from "../../../../shared/markdown-color";
import { readerApiPath } from "../../shared/api-path";
import { readerHref } from "../../shared/reader-link";
import { hasInlineArabic } from "../../../../shared/markdown-inline-arabic";
import { digits } from "../../../../shared/verse-script";
import JSZip from "jszip";
import sanitize from "sanitize-html";

type Entry = {id: string; chapter: string; group:string; index: number; section: number};
export type Passage = Entry & {label: string; ref: string; href?: string; folio: string};
export type EpubHeading = {title:string; index:number; range?:string; children:EpubHeading[]};
export type EpubSection = {
  end: number;
  entries: Passage[];
  flows: string[];
  rtl: boolean;
};

const classes = ["epub-title", "epub-part", "epub-chain", "epub-body", "epub-commentary",
  "epub-grade", "epub-opening", "epub-source"];
function passageBody(article: Element) {
  const body = document.createElement("div");
  body.className = "epub-entry";
  body.innerHTML = sanitize(article.innerHTML, {
    allowedTags: [...sanitize.defaults.allowedTags, "h1", "h2", "aside"],
    allowedClasses: {span:["quran-ayah", "epub-invocation", "markdown-inline-arabic"], div:classes,
      h3:["epub-passage-title"], section:["epub-subpassage"], a:["epub-verse"]},
    allowedStyles: textColorStyles,
    allowedAttributes: {
      span:["class","id","style"], div:["class"], h3:["class"], section:["class"],
      a:["class","href","id","role","aria-label","epub:type"],
      aside:["id","role","epub:type"], "*":["lang","dir"],
    },
  });
  for (const a of body.querySelectorAll('[role="doc-noteref"]')) a.classList.add("footnote-ref");
  for (const a of body.querySelectorAll('[role="doc-backlink"]')) a.classList.add("footnote-backref");
  // A joining mark such as ⁀ separates Arabic spans. The heading itself
  // determines their order, even when the surrounding commentary is English.
  for (const heading of body.querySelectorAll<HTMLElement>(":is(h1,h2,h3,h4,h5,h6):not([dir])")) {
    const text = heading.textContent || "";
    if (hasInlineArabic(text) && !/(?!\p{Script=Arabic})\p{L}/u.test(text)) heading.dir = "rtl";
  }
  return body;
}

function block(className: string, text = "") {
  const div = document.createElement("div");
  div.className = className;
  div.textContent = text;
  return div;
}
const ornament = () => block("epub-ornament");

function surahHeading(opening: Element, ref: string) {
  const name = document.createElement("span");
  name.className = "quran-surah-name";
  name.dir = "ltr";
  name.setAttribute("aria-hidden", "true");
  name.textContent = "surah" + ref.split(":")[0].padStart(3, "0");
  opening.prepend(name);
  const heading = opening.querySelector("h3");
  if (heading) {
    const h2 = document.createElement("h2");
    h2.append(...heading.childNodes);
    heading.replaceWith(h2);
  }
  opening.querySelector('p[lang="ar"]')?.classList.add("epub-basmalah");
}

function localReference(link: HTMLAnchorElement | null) {
  const url = URL.parse(link?.getAttribute("href") || "");
  if (!url || !/^https?:$/.test(url.protocol)) return;
  const href = readerHref(url.pathname + url.search + url.hash);
  link?.setAttribute("href", href);
  return href;
}

function prepare(article: Element, page: Entry, type: string, title: string) {
  const body = passageBody(article);
  const link = body.querySelector<HTMLAnchorElement>(":scope > h2 > a");
  const ref = article.getAttribute("data-ref") || "";
  const printPage = article.getAttribute("data-page");
  const source = article.getAttribute("data-parent");
  const href = localReference(link);
  const entry: Passage = {...page, href, ref, label:link?.textContent || page.chapter,
    folio: printPage ? "p. " + printPage : type === "sirah" && ref ? "§ " + ref : ref || page.chapter};
  if (page.id === "details") {
    const cover = block("epub-title-page");
    cover.append(...body.querySelectorAll(":scope > h1, :scope > h1 + p"), ornament());
    // Keep each label with its value when the colophon spans columns.
    const details = body.querySelector("dl");
    const credits = block("epub-credits");
    for (const term of details?.querySelectorAll("dt") || []) {
      const value = term.nextElementSibling;
      if (!value) continue;
      const row = block("epub-credit");
      const label = document.createElement("small");
      label.textContent = term.textContent;
      row.append(label, ...value.childNodes);
      (term.textContent.toLowerCase().includes("title") ? cover : credits).append(row);
    }
    details?.remove();
    body.prepend(cover, credits);
    return {entry, body};
  }
  if (!ref || !type) return {entry, body}; // Older cached EPUBs.
  link?.parentElement?.remove();
  const reference = (text: string) => {
    const a = document.createElement("a");
    a.className = "epub-reference";
    a.textContent = text;
    if (href) a.setAttribute("href",href);
    return a;
  };
  const languages = [...body.querySelectorAll<HTMLElement>(":scope > div[lang]:not(.epub-source, .epub-opening)")];
  const english = languages.find(n => n.lang === "en");
  const arabic = languages.find(n => n.lang === "ar");
  const opening = body.querySelector(".epub-opening");
  if (opening) surahHeading(opening, ref);
  if (type === "hadith") {
    const heading = english?.querySelector(".epub-title");
    if (heading) body.prepend(heading);
    const chain = english?.querySelector(".epub-chain");
    if (chain) {
      const walker = document.createTreeWalker(chain, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        node.data = node.data.replace(/ > /g, " › ");
      }
    }
    body.prepend(reference("Hadith " + ref));
    if (languages.length > 1) languages[0].after(ornament());
    entry.folio = title + " " + ref;
  } else if (type === "trans") {
    const heading = body.querySelector(".epub-passage-title");
    (heading || opening)?.after(ornament());
    for (const link of body.querySelectorAll<HTMLAnchorElement>(".epub-subpassage > h4 > a, a.epub-verse"))
      localReference(link);
  } else if (type === "tafsir") {
    const ayahs = body.querySelector(":scope > .epub-source");
    if (ayahs) ayahs.after(ornament(), block("epub-author",title));
  } else if (type === "sharh" || type === "sirah") {
    for (const lang of languages) {
      const ar = lang.lang === "ar";
      const heading = lang.querySelector(".epub-title");
      if (type === "sharh") {
        const parent = ar ? article.getAttribute("data-parent-ar") || source : source;
        lang.prepend(reference(parent ? parent + " " + (ar ? digitsText(ref) : ref) : entry.label));
        const quotation = lang.querySelector(".epub-source");
        if (quotation) quotation.after(ornament());
        if (!heading) lang.querySelector(".epub-commentary")?.before(block("epub-author", title));
      } else {
        const chapter = /^\d+(?:\.\d+)?$/.test(page.group)
          ? (ar ? "الفصل " + digitsText(page.group) : "Chapter " + page.group) : page.chapter;
        lang.prepend(reference(chapter));
        historyOpening(lang, heading);
      }
    }
    if (english && arabic && languages.length === 2) {
      // Put the translation on the left, including in a one-column reading order.
      body.prepend(english);
      const facing = block("epub-entry");
      facing.append(arabic);
      return {entry, body, facing};
    }
  }
  return {entry, body};
}

function historyOpening(lang: HTMLElement, heading: Element | null) {
  const intro = lang.querySelector(".epub-body > p:first-child");
  // Compare only. History also alternates between the two spellings of
  // السماوات in its titles. Keep the original vocalised wording on the page.
  const plain = (el:Element) => el.textContent.trim().normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/(^|\s)السماوات(?=\s|$)/gu, "$1السموات");
  if (intro && heading && !intro.childElementCount && plain(intro) === plain(heading)) {
    heading.replaceChildren(intro);
  } else if (intro?.textContent.trimStart().startsWith("✧")) {
    intro.classList.add("epub-subtitle");
  }
  heading?.after(ornament());
  if (lang.lang === "en") {
    const lead = lang.querySelector(".epub-body > p:not(.epub-subtitle)");
    if (lead && /^[A-Z]/.test(lead.textContent.trim())) lead.classList.add("epub-lead");
  }
}

function digitsText(ref: string) {
  return ref.replace(/\d+/g, n => digits(Number(n)));
}

export async function openPublication(alias: string, signal: AbortSignal) {
  const session = alias === khattabAlias && auth();
  const response = await fetch(readerApiPath("/books/" + encodeURIComponent(alias) + "/download.epub"), {signal, headers: session ? accountHeaders(session) : undefined});
  if (!response.ok) throw Error("Unable to download this EPUB.");
  const archive = await JSZip.loadAsync(await response.arrayBuffer());
  const parser = new DOMParser();
  async function read(path: string) {
    const file = archive.file("book/" + path);
    if (!file) throw Error("Missing EPUB chapter.");
    return parser.parseFromString(await file.async("string"), "application/xhtml+xml");
  }
  const contents = await read("nav.xhtml");
  const title = contents.querySelector("h1")?.textContent || alias;
  const type = contents.querySelector("nav")?.getAttribute("data-book-type") || "";
  const pages: Entry[] = [];
  const chapters: EpubHeading[] = [];
  const indices = new Map<string, number>();
  const sections: {file:string; entries:Entry[]; end:number}[] = [];
  let previousGroup: string | null = null;
  // A chapter can span many files. Only the spine metadata allocates pages,
  // never the links to headings within those pages.
  for (const link of contents.querySelectorAll("nav [data-items]")) {
    const file = link.getAttribute("data-file") || link.getAttribute("href")!;
    const group = link.getAttribute("data-chapter") ?? file;
    const chapter = link.closest("a")?.textContent || "";
    if (group !== previousGroup) {
      const number = link.getAttribute("data-number");
      const title = number && !chapter.startsWith("Surah ") ? number + ". " + chapter : chapter;
      chapters.push({title, index:pages.length, children:[]});
    }
    previousGroup = group;
    // Keep every exported ID at its original offset for existing links and
    // bookmarks. Only the first ID of a translation passage starts a new article.
    const starts = link.getAttribute("data-passages");
    const passages = starts ? new Set(starts.split(" ")) : undefined;
    for (const id of (link.getAttribute("data-items") || "").split(" ").filter(Boolean)) {
      if (sections.at(-1)?.file !== file || (type !== "hadith" && type !== "trans"))
        sections.push({file, entries:[], end:0});
      const page = {id, chapter, group, index:pages.length, section:sections.length - 1};
      indices.set(id, page.index);
      const section = sections[page.section];
      if (!passages || passages.has(id)) section.entries.push(page);
      section.end = pages.push(page);
    }
  }
  if (!pages.length) throw Error("This EPUB has no readable pages.");
  let chapter: EpubHeading | undefined;
  let sectionHeading: EpubHeading | undefined;
  let root = 0;
  for (const link of contents.querySelectorAll("nav a[data-level]")) {
    const level = link.getAttribute("data-level");
    if (level === "1") {
      chapter = chapters[root++];
      sectionHeading = undefined;
      continue;
    }
    const index = indices.get(link.getAttribute("href")?.split("#")[1] || "");
    if (index == null) continue;
    const heading: EpubHeading = {title:link.textContent || "", index,
      range:link.getAttribute("data-range") || undefined, children:[]};
    if (level === "2") {
      sectionHeading = heading;
      chapter?.children.push(heading);
    } else if (level === "3") sectionHeading?.children.push(heading);
  }
  // Decompress only the current XHTML chunk. Long commentary books can contain
  // thousands of chunks, each independently addressable by the contents list.
  let cached: {file:string; document:Promise<Document>} | undefined;
  async function section(index: number): Promise<EpubSection> {
    const {file, entries, end} = sections[index];
    if (cached?.file !== file) cached = {file, document:read(file)};
    const doc = await cached.document;
    const passages = entries.map(page => {
      const article = doc.getElementById(page.id)?.closest("article");
      if (!article) throw Error("Unable to locate this passage.");
      return prepare(article, page, type, title);
    });
    const first = passages[0];
    const flows = [passages.map(p => p.body.outerHTML).join("")];
    if (first.facing) flows.push(first.facing.outerHTML);
    const rtl = !first.facing && !!first.body.querySelector(':scope > div[dir="rtl"], .epub-subpassage > div[dir="rtl"]') &&
      !first.body.querySelector(':scope > div[dir="ltr"], .epub-subpassage > div[dir="ltr"]');
    return {end, entries:passages.map(p => p.entry), flows, rtl};
  }
  return {pages, indices, chapters, section, title, type};
}

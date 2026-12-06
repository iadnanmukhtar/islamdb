import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { setImmediate as yieldToReaders } from "node:timers/promises";
import { Readable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { inlineArabicHtml } from "../../../shared/markdown-inline-arabic.js";
import { addEpubFonts } from "./epub-fonts.js";
import MarkdownIt from "markdown-it";
import footnotes from "markdown-it-footnote";
import { settings } from "../../db.js";
import tafsir from "../quran/services/Tafsir.js";
import type { ExportBook } from "./bookExportData.js";

const markdown = new MarkdownIt({xhtmlOut: true}).use(footnotes);
// Preserve quotation scope across inline emphasis and links without wrapping markup itself.
markdown.renderer.rules.text = (tokens, i, _options, env) => {
  const text = tokens[i].content;
  const regular = (value: string) => env.arabic ? xml(value) : inlineArabicHtml(value, xml);
  if (!env.ayah && !/[﴿﴾]/u.test(text)) return regular(text);
  return text.split(/(?=﴿)|(?<=﴾)/u).map(run => {
    if (run.startsWith("﴿")) env.ayah = true;
    const html = env.ayah ? '<span class="quran-ayah" lang="ar">' + xml(run) + "</span>" : regular(run);
    if (run.endsWith("﴾")) env.ayah = false;
    return html;
  }).join("");
};
markdown.renderer.rules.image = (tokens, i) => xml(tokens[i].content);
markdown.renderer.rules.link_open = (tokens, i) => {
  const href = tokens[i].attrGet("href") || "";
  return /^https?:\/\//i.test(href) ? '<a href="' + xml(href) + '">' : "<span>";
};
markdown.renderer.rules.link_close = (tokens, i) => {
  for (let j = i - 1; j >= 0; j--)
    if (tokens[j].type === "link_open") return /^https?:\/\//i.test(tokens[j].attrGet("href") || "") ? "</a>" : "</span>";
  return "</span>";
};

// Each language of each passage is rendered separately inside a shared XHTML chapter.
const rules = markdown.renderer.rules;
type NoteToken = {meta: {id:number; subId?:number; label?:string}};
function noteIds(token: NoteToken, prefix: string) {
  const note = prefix + "-fn-" + (token.meta.id + 1);
  return {note, ref:note + "-ref-" + ((token.meta.subId || 0) + 1)};
}
rules.footnote_ref = (tokens, i, _options, env) => {
  const token = tokens[i];
  const {note, ref} = noteIds(token, env.prefix);
  const number = /^\p{Nd}+$/u.test(token.meta.label || "") ? token.meta.label : token.meta.id + 1;
  return `<sup><a epub:type="noteref" role="doc-noteref" id="${ref}" href="#${note}">${xml(number)}</a></sup>`;
};
rules.footnote_block_open = rules.footnote_block_close = () => "";
rules.footnote_open = (tokens, i, _options, env) =>
  `<aside epub:type="footnote" role="doc-footnote" id="${noteIds(tokens[i], env.prefix).note}">`;
rules.footnote_close = () => "</aside>\n";
rules.footnote_anchor = (tokens, i, _options, env) =>
  ` <a role="doc-backlink" aria-label="Return to reference" href="#${noteIds(tokens[i], env.prefix).ref}">↩</a>`;

function renderPassageNotes(fields: string[], notes: string[], prefix: string, arabic: boolean) {
  let text = fields.join("\n\n");
  let definitions = "";
  for (const [index, note] of notes.entries()) {
    if (/^\[\^[^\]\n]+\]:/m.test(note)) {
      definitions += "\n\n" + tafsir.prepareMarkdownFootnotesForRendering(note);
    } else {
      // A standalone editorial note applies to the passage as a whole.
      let label = "editorial-" + (index + 1);
      while (text.includes("[^" + label + "]") || definitions.includes("[^" + label + "]")) label += "-";
      text = text.trimEnd() + "[^" + label + "]";
      definitions += "\n\n[^" + label + "]: " + note.trim().replace(/\n/g, "\n    ");
    }
  }
  // Preserve source definitions even when an edition omitted the inline callout.
  const references = new Set(Array.from(text.matchAll(/\[\^([^\]\n]+)\](?!:)/g), m => m[1]));
  const missing = Array.from((text + definitions).matchAll(/^\[\^([^\]\n]+)\]:/gm), m => m[1])
    .filter(label => !references.has(label));
  if (missing.length) text = [...new Set(missing)].map(label => "[^" + label + "]").join("") + "\n\n" + text;
  let source = tafsir.inlineFootnoteLinksToMarkdown(text + definitions);
  if (arabic) source = tafsir.bracketedFootnotesToMarkdown(source);
  return markdown.render(source.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ""), {prefix, arabic});
}

function xml(value: unknown) {
  return markdown.utils.escapeHtml(String(value ?? "")).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
}
function page(title: string, body: string) {
  return `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en"><head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="typography.css"/></head><body>${body}</body></html>`;
}

export async function writeBookEpub(path: string, json: string, book: ExportBook,
  headings = new Map<string,string>(), parentAliases = new Map<number,string>()) {
  const zip = new ZipFile();
  const output = createWriteStream(path, {flags:"wx"});
  const written = pipeline(zip.outputStream, output);
  written.catch(() => {}); // Also observe disk errors while preparing the next chapter.
  const add = (name: string, text: string, compress = true) =>
    zip.addBuffer(Buffer.from(text), name, {compress, compressionLevel: compress ? 1 : 0, forceDosTimestamp:true});
  const title = book.name_en || book.name || book.alias;
  const chapters: {label: string; ids: string[]; group: string}[] = [];
  const origin = settings.publication.publicOrigin || "https://hadithunlocked.com";
  const alias = encodeURIComponent(book.alias);
  const source = "Hadith/Quran Unlocked";
  let ids: string[] = [];
  let count = 0;
  let chunk = "", label = "", group = "";
  let sliceStarted = performance.now();
  const languages = new Set<string>();
  async function flush() {
    if (!chunk) return;
    const source = Readable.from([Buffer.from(page(label, chunk))]);
    chapters.push({label, ids, group});
    ids = [];
    zip.addReadStream(source, "book/" + chapters.length + ".xhtml", {compressionLevel:1});
    // Do not queue the rest of the book in memory while zlib or disk is busy.
    await Promise.race([finished(source), written]);
    chunk = "";
  }
  const input = createReadStream(json, {encoding:"utf8"});
  try {
    add("mimetype", "application/epub+zip", false);
    add("META-INF/container.xml", '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
    const fontManifest = await addEpubFonts(zip);
    for await (const line of createInterface({input, crlfDelay:Infinity})) {
      if (!line.startsWith("  {")) continue;
      const r = JSON.parse(line.replace(/,$/, ""));
      const chapter = String(r.surah ?? r.h1 ?? "");
      const ref = r.surah ? r.surah + ":" + r.ayahFrom + (r.ayahTo !== r.ayahFrom ? "–" + r.ayahTo : "") : String(r.num || r.parentId || r.id);
      if (chapter !== group || chunk.length >= 120000) await flush();
      if (!chunk) {
        group = chapter;
        label = headings.get(chapter) || (r.surah ? "Surah " + chapter : chapter ? "Chapter " + chapter : title);
      }
      const id = (r.kind || "entry") + "-" + r.id;
      ids.push(id);
      count++;
      let path = "/" + alias + ":" + encodeURIComponent(ref);
      if (book.type === "tafsir") path = tafsir.passageUrl({alias:book.alias} as Parameters<typeof tafsir.passageUrl>[0], r.surah, r.ayahFrom, r.ayahTo);
      if (book.type === "trans") path = "/quran/" + alias + "/quran:" + r.surah + ":" + r.ayahFrom;
      if (book.type === "sharh") path = r.kind === "heading" ? "/sharh/" + alias + "/heading/" + r.id :
        "/" + encodeURIComponent(parentAliases.get(Number(r.sourceBookId))!) + ":" + encodeURIComponent(ref);
      const reference = title + " " + ref;
      chunk += '<article id="' + xml(id) + '"><h2><a href="' + xml(new URL(path, origin).href) + '">' + xml(reference) + "</a></h2>";
      for (const lang of ["ar", "en", "ur"]) {
        const suffix = lang === "ar" ? "" : "_" + lang;
        const fields = ["title","part","chain","body","text"].map(k => r[k + suffix]).filter(Boolean);
        const notes = ["footnote","footnotes","note"].map(k => r[k + suffix]).filter(Boolean);
        if (!fields.length && !notes.length) continue;
        languages.add(lang);
        chunk += `<div lang="${lang}" xml:lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}">` +
          renderPassageNotes(fields, notes, id + "-" + lang, lang === "ar") + "</div>";
      }
      if (r.gradeText) chunk += "<p>" + xml(r.gradeText) + "</p>";
      chunk += "</article>";
      if (performance.now() - sliceStarted >= 15) {
        await yieldToReaders();
        sliceStarted = performance.now();
      }
    }
    await flush();
    if (!chapters.length) throw Error("Book contains no entries");
    const details = [["Full title", book.title_en], ["Arabic title", book.title], ["Author", book.author_en || book.author],
      ["Author (Arabic)", book.author], ["Death", book.death], ["Publisher", book.publisher], ["Publication year", book.published_year],
      ["Entries", count], ["Source", source]].filter(([,value]) => value);
    add("book/details.xhtml", page(title, '<article id="details"><h1>' + xml(title) + '</h1><p lang="ar" dir="rtl">' +
      xml(book.name) + "</p><dl>" + details.map(([k,v]) => "<dt>" + xml(k) + "</dt><dd>" + inlineArabicHtml(String(v), xml) + "</dd>").join("") +
      "</dl>" + markdown.render(book.description || "", {prefix:"details"}) + "</article>"));
    add("book/nav.xhtml", page(title, '<nav epub:type="toc"><h1>' + xml(title) + '</h1><ol><li><a href="details.xhtml" data-items="details">Book details</a></li>' +
      chapters.map((c,i) => `<li><a href="${i+1}.xhtml" data-chapter="${xml(c.group)}" data-items="${c.ids.join(" ")}">${xml(c.label)}</a></li>`).join("") + "</ol></nav>"));
    add("book/content.opf", `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:islamdb:book:${book.id}</dc:identifier>
      <dc:title>${xml(title)}</dc:title><dc:source>${source}</dc:source>${Array.from(languages.size ? languages : ["en"], lang => `<dc:language>${lang}</dc:language>`).join("")}
      <dc:creator>${xml(book.author_en || book.author || "IslamDB")}</dc:creator>
      <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, "Z")}</meta></metadata>
      <manifest>${fontManifest}<item id="details" href="details.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      ${chapters.map((_,i) => `<item id="c${i}" href="${i+1}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest>
      <spine><itemref idref="details"/>${chapters.map((_,i) => `<itemref idref="c${i}"/>`).join("")}</spine></package>`);
    zip.end();
    await written;
  } finally {
    input.destroy();
    output.destroy();
  }
}

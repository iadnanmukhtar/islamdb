import { createReadStream, createWriteStream } from "node:fs";
import { createInterface } from "node:readline";
import { setImmediate as yieldToReaders } from "node:timers/promises";
import { Readable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { bookPath } from "../../../shared/book-path.js";
import { inlineArabicHtml } from "../../../shared/markdown-inline-arabic.js";
import { readerLink } from "../../../shared/reader-host.js";
import { addEpubFonts } from "./epub-fonts.js";
import { epubChapterKey, epubGroups, type EpubSources } from "./epub-sources.js";
import { renderEntry, xml, description, quranRange, translationGroups } from "./epub-passages.js";
import { EpubChapter } from "./epub-outline.js";
import { settings } from "../../db.js";
import tafsir from "../quran/services/Tafsir.js";
import type { ExportBook } from "./bookExportData.js";

function page(title: string, body: string) {
  return `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en"><head><title>${xml(title)}</title><link rel="stylesheet" type="text/css" href="typography.css"/></head><body>${body}</body></html>`;
}

export async function writeBookEpub(path: string, json: string, book: ExportBook,
  headings = new Map<string,string>(), parentAliases = new Map<number,string>(), sources?: EpubSources) {
  const zip = new ZipFile();
  const output = createWriteStream(path, {flags:"wx"});
  const written = pipeline(zip.outputStream, output);
  written.catch(() => {}); // Also observe disk errors while preparing the next chapter.
  const add = (name: string, text: string, compress = true) =>
    zip.addBuffer(Buffer.from(text), name, {compress, compressionLevel: compress ? 1 : 0, forceDosTimestamp:true});
  const title = book.name_en || book.name || book.alias;
  const chapters: EpubChapter[] = [];
  const spine: string[] = [];
  const nextFile = () => (spine.length + 1) + ".xhtml";
  const origin = new URL(settings.publication.publicOrigin || "https://hadithunlocked.com");
  const alias = encodeURIComponent(book.alias);
  const publicUrl = (path: string) => new URL(readerLink(path, origin.hostname), origin).href;
  const ayahPath = (surah: number, ayah: number) => "/quran/" + alias + "/quran:" + surah + ":" + ayah;
  const source = "Hadith/Quran Unlocked";
  let ids: string[] = [], passages: string[] = [];
  let count = 0;
  let chunk = "";
  let openedSurah: number | undefined;
  let sliceStarted = performance.now();
  const languages = new Set<string>();
  async function flush() {
    if (!chunk) return;
    const chapter = chapters.at(-1)!;
    const source = Readable.from([Buffer.from(page(chapter.label, chunk))]);
    const file = nextFile();
    chapter.chunks.push({file, ids, passages});
    spine.push(file);
    ids = [];
    passages = [];
    zip.addReadStream(source, "book/" + file, {compressionLevel:1});
    // Do not queue the rest of the book in memory while zlib or disk is busy.
    await Promise.race([finished(source), written]);
    chunk = "";
  }
  const input = createReadStream(json, {encoding:"utf8"});
  try {
    add("mimetype", "application/epub+zip", false);
    add("META-INF/container.xml", '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
    const fontManifest = await addEpubFonts(zip);
    // Each introduction is independently addressable, without a verse or an entry number.
    const introductions = book.introductions ?? [];
    for (const article of introductions) {
      const group = "intro-" + article.id;
      ids.push(group);
      const label = article.title_en || article.title || "Introduction";
      chapters.push(new EpubChapter(group, label));
      const fragment = introductions.length > 1 ? "#article-" + Number(article.h2) : "";
      const href = publicUrl(bookPath(book.type, book.alias) + "/introduction" + fragment);
      chunk = renderEntry({body:article.intro, body_en:article.intro_en},
        {id:group, type:book.type, ref:"", href, reference:label, languages});
      await flush();
    }
    const lines = createInterface({input, crlfDelay:Infinity});
    for await (const {rows, parent, passage} of epubGroups(lines, book.type, sources)) {
      const r = rows[0], last = rows[rows.length - 1];
      const chapter = r.surah ?? r.h1;
      const key = epubChapterKey(chapter, book.type === "sharh" ? r.sourceBookId : undefined);
      const range = r.surah ? quranRange(r.surah, r.ayahFrom, last.ayahTo) : undefined;
      const ref = range?.ref ?? String(r.num || r.parentId || r.id);
      let current = chapters.at(-1);
      if (key !== current?.group || chunk.length >= 120000) await flush();
      if (key !== current?.group) {
        const number = epubChapterKey(chapter);
        const label = headings.get(key) || (r.surah ? "Surah " + number : number ? "Chapter " + number : title);
        current = new EpubChapter(key, label, r.surah);
        chapters.push(current);
      }
      // Keep the original entry order and anchor IDs addressable across new passage boundaries.
      const anchors = rows.map(row => (row.kind || "entry") + "-" + (row.id ?? row.sourceId));
      ids.push(...anchors);
      count += rows.length;
      const translation = book.type === "trans" ? translationGroups(rows.map((row, i) => ({
        row, id:anchors[i], href:publicUrl(ayahPath(row.surah, row.ayahFrom)),
      })), passage) : undefined;
      if (translation) passages.push(anchors[0]);
      const id = translation ? "passage-" + anchors[0] : anchors[0];
      let path = "/" + alias + ":" + encodeURIComponent(ref);
      if (book.type === "tafsir") path = tafsir.passageUrl({alias:book.alias} as Parameters<typeof tafsir.passageUrl>[0], r.surah, r.ayahFrom, r.ayahTo);
      if (translation) path = passage ? "/quran/" + alias + "/" + r.surah + "/" + passage.number : ayahPath(r.surah, r.ayahFrom);
      if (book.type === "sharh") path = r.kind === "heading" ? "/sharh/" + alias + "/heading/" + r.id :
        "/" + encodeURIComponent(parentAliases.get(Number(r.sourceBookId))!) + ":" + encodeURIComponent(ref);
      const reference = title + " " + ref;
      const href = publicUrl(path);
      const opening = range?.from === 1 && openedSurah !== Number(r.surah);
      if (opening) openedSurah = Number(r.surah);
      const context = {id, ref, href, reference, type:book.type, languages, parent, sources,
        opening: opening ? current.label : undefined, translation, passage};
      current.addEntry(nextFile(), anchors[0], r, headings, context);
      chunk += renderEntry(r, context);
      if (performance.now() - sliceStarted >= 15) {
        await yieldToReaders();
        sliceStarted = performance.now();
      }
    }
    await flush();
    if (!count) throw Error("Book contains no entries");
    const details = [["Full title", book.title_en], ["Arabic title", book.title], ["Author", book.author_en || book.author],
      ["Author (Arabic)", book.author], ["Death", book.death], ["Publisher", book.publisher], ["Publication year", book.published_year],
      ["Entries", count], ["Source", source]].filter(([,value]) => value);
    add("book/details.xhtml", page(title, '<article id="details"><h1>' + xml(title) + '</h1><p lang="ar" dir="rtl">' +
      xml(book.name) + "</p><dl>" + details.map(([k,v]) => "<dt>" + xml(k) + "</dt><dd>" + inlineArabicHtml(String(v), xml) + "</dd>").join("") +
      "</dl>" + description(book.description || "") + "</article>"));
    add("book/nav.xhtml", page(title, '<nav epub:type="toc" data-book-type="' + xml(book.type) + '"><h1>' + xml(title) + '</h1><ol><li><a href="details.xhtml" data-level="1" data-items="details">Book details</a></li>' +
      chapters.map(chapter => chapter.navigation()).join("") + "</ol></nav>"));
    add("book/content.opf", `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book-id">urn:islamdb:book:${book.id}</dc:identifier>
      <dc:title>${xml(title)}</dc:title><dc:source>${source}</dc:source>${Array.from(languages.size ? languages : ["en"], lang => `<dc:language>${lang}</dc:language>`).join("")}
      <dc:creator>${xml(book.author_en || book.author || "IslamDB")}</dc:creator>
      <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, "Z")}</meta></metadata>
      <manifest>${fontManifest}<item id="details" href="details.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      ${spine.map((file,i) => `<item id="c${i}" href="${file}" media-type="application/xhtml+xml"/>`).join("")}</manifest>
      <spine><itemref idref="details"/>${spine.map((_,i) => `<itemref idref="c${i}"/>`).join("")}</spine></package>`);
    zip.end();
    await written;
  } finally {
    input.destroy();
    output.destroy();
  }
}

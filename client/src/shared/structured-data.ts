import { readerLink } from "../../../shared/reader-host";
import type { Row } from "./data";
import { chapterNumber } from "../features/reader/book-heading-number";

export interface Entity {
  "@type": string;
  "@id"?: string;
  isPartOf?: Entity;
  [property: string]: unknown;
}

// Keys are canonical work paths. Authority IDs identify the original work and its compiler.
const authorities: Record<string, { work: string; compiler?: string }> = {
  "/quran": { work: "Q428" },
  "/bukhari": { work: "Q1023470", compiler: "Q241026" },
  "/muslim": { work: "Q886659", compiler: "Q140124" },
};
const wikidata = (id: string) => "https://www.wikidata.org/entity/" + id;

export function bookEntity(book: Row, url: string): Entity {
  const registry = authorities[url];
  const name = book.fullAuthor || book.author_en || book.authorShortName_en || book.fullAuthorAr || book.authorShortName || (!["mushaf", "dictionary"].includes(book.type) && book.author);
  return {
    "@type": "Book", "@id": url + "#book", url,
    name: book.name_en || book.shortName_en || book.name || book.alias,
    alternateName: book.name || book.shortName || undefined,
    sameAs: registry && wikidata(registry.work),
    [book.type === "trans" ? "translator" : "author"]: name ? {
      ...(registry?.compiler && { "@id": wikidata(registry.compiler), "@type": "Person" }),
      name, alternateName: book.fullAuthorAr || book.authorShortName || book.authorAr || undefined,
    } : undefined,
    translationOfWork: book.type === "trans" ? { "@id": "/quran#book" } : undefined,
  };
}

export const quranWork = bookEntity({ name_en: "Quran", name: "القرآن" }, "/quran");

export function quranChapter(chapter: Row, surah: string): Entity {
  return { "@type": "Chapter", "@id": "/quran/" + surah + "#chapter", url: "/quran/" + surah,
    name: chapter.title_en || chapter.title, alternateName: chapter.title, isPartOf: quranWork };
}

export function quranPassage(chapter: Row, reference: string): Entity {
  const surah = reference.split(":")[0];
  return {
    "@type": "CreativeWork", "@id": "/quran:" + reference + "#passage", name: "Quran " + reference,
    isPartOf: quranChapter(chapter, surah),
  };
}

export function hadithContext(book: Row, headings: Row[]): Entity {
  const path = "/" + book.alias;
  let parent = bookEntity(book, path);
  for (const heading of headings) {
    const numbers = chapterNumber(heading);
    const chapter = Number(heading.level) === 1;
    const url = heading.locationKey ? heading.href : path + "/" + numbers.join("/");
    parent = { "@type": chapter ? "Chapter" : "CreativeWork", "@id": url + (chapter ? "#chapter" : "#section"),
      url, name: heading.title_en || heading.title || numbers.join("."), alternateName: heading.title, isPartOf: parent };
  }
  return parent;
}

export function catalogEntity(path: string, books: Row[]): Entity {
  return { "@type": "ItemList", "@id": path + "#catalog", numberOfItems: books.length,
    itemListElement: books.map((book, index) => ({ "@type": "ListItem", position: index + 1,
      item: bookEntity(book, book.href) })) };
}

interface PageInput {
  site: { home: string; name: string; websiteName: string; image: string };
  url: string; title: string; description: string; image: string; modified?: string; published?: string;
  entity?: Entity; pageType?: string;
}

function readingBreadcrumb(input: PageInput, home: string, absolute: (path: string) => string) {
  // The library links to books, and their contents link to reading pages.
  // Intermediate chapter URLs may redirect to the first section.
  let book = input.entity;
  while (book && book["@type"] !== "Book") book = book.isPartOf;
  if (!book || typeof book.url !== "string" || !book.name || input.url === home) return;
  const bookUrl = absolute(book.url);
  const trail = [{ name: input.site.name, item: home }];
  if (bookUrl !== home) trail.push({ name: String(book.name), item: bookUrl });
  if (input.url !== bookUrl) {
    const name = book === input.entity ? input.title : input.entity?.name || input.title;
    trail.push({ name: String(name), item: input.url });
  }
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((entry, index) => ({ "@type": "ListItem", position: index + 1, ...entry })),
  };
}

export function serializePage(input: PageInput) {
  const { origin, hostname } = new URL(input.url);
  const absolute = (path: string) => new URL(readerLink(path, hostname), origin).href;
  const home = origin + input.site.home;
  const website = { "@type": "WebSite", "@id": home + "#website", url: home, name: input.site.websiteName, image: origin + input.site.image };
  const page = { "@type": input.pageType || "WebPage", "@id": input.url + "#webpage", url: input.url,
    name: input.title, description: input.description, image: input.image, dateModified: input.modified,
    datePublished: input.published, isPartOf: { "@id": website["@id"] },
    breadcrumb: readingBreadcrumb(input, home, absolute),
    mainEntity: input.entity && { "@id": input.url + "#content", ...input.entity } };
  // Escape the HTML raw-text terminator. JSON.parse restores the original Unicode text.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [website, page] }, (key, value) =>
    (key === "@id" || key === "url") && typeof value === "string" && /^\/(?!\/)/.test(value)
      ? absolute(value) : value
  ).replace(/</g, "\\u003c");
}

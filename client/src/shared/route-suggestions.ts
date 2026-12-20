import { helpGuides } from "../../../shared/help-guides";
import { collections, catalogPath } from "../features/library/collections";
import { load, type Row } from "./data";

export type Link = { label: string; href: string };
export type Recovery = {
  title: string; message: string; primary: Link; detail?: string; secondary?: Link;
};
export const books = { label: "Browse the books", href: "/books" };
export const quran = { label: "Browse the Quran", href: "/quran" };
export function page(primary: Link, message: string, secondary?: Link): Recovery {
  return { title: "Page not found", message, primary, secondary: secondary?.href === primary.href ? undefined : secondary };
}

function nearby(input: string, name: string) {
  const a = input.toLowerCase(), b = name.toLowerCase();
  if (Math.abs(a.length - b.length) > 1 || a === b || a.length < 3) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

type Candidate = Link & { keys: string[] };
function unique(input: string, choices: Candidate[]) {
  const exact = choices.filter(c => c.keys.some(key => key.toLowerCase() === input.toLowerCase()));
  const matches = exact.length ? exact : choices.filter(c => c.keys.some(key => nearby(input, key)));
  const distinct = new Map(matches.map(c => [c.href, c]));
  if (distinct.size === 1) return distinct.values().next().value;
}

const named = [
  ["/help", "Help"], ["/community", "Community"], ["/blog", "Articles"],
  ["/settings", "Settings"], ["/bookmarks", "Bookmarks"], ["/notebook", "My Notebook"],
  ["/about", "About"], ["/credits", "Sources and credits"], ["/terms", "Terms"], ["/quran", "Quran"], ["/books", "Books"],
  ["/mudhakkir", "Mudhakkir"], ["/sharh", "Hadith explanations"],
  ["/community/following", "Following"], ["/community/mine", "My profile"],
  ["/community/write", "Write a post"], ["/community/email-preferences", "Email preferences"],
  ["/quran/translations", "Quran translations"], ["/quran/tafsir", "Tafsir"],
  ["/quran/page", "Mushaf"], ["/quran/review", "Mudhakkir"], ["/quran/settings", "Quran settings"],
  ["/quran/notebook", "My Notebook"],
  ...Object.values(helpGuides).map(g => [g.path, g.title]),
];
const siteChoices = named.map(([href, label]) => ({ href, label, keys: [href] }));
const shelfChoices = collections.map(([key, label]) => ({
  href: "/books?" + key, label, keys: ["/books/" + key, "/books/" + label.toLowerCase()],
}));

export async function siteSuggestion(path: string) {
  const candidate = unique(path, [...siteChoices, ...shelfChoices]);
  if (candidate && candidate.href !== path)
    return page(candidate, "Did you mean " + candidate.label + "?");
  // If the namespace alone is misspelled, keep a verified child destination.
  const parts = path.split("/");
  for (let end = Math.min(parts.length - 1, 3); end > 1; end--) {
    const prefix = parts.slice(0, end).join("/");
    if (siteChoices.some(c => c.href === prefix)) break;
    const correctedParent = unique(prefix, siteChoices);
    if (!correctedParent) continue;
    const corrected = correctedParent.href + "/" + parts.slice(end).join("/");
    const child = unique(corrected, [...siteChoices, ...shelfChoices]);
    if (child) return page(child, "Did you mean " + child.label + "?", correctedParent);
    if (/^\/(?:quran|sharh)(?:\/|$)/.test(correctedParent.href) && await readerDestination(corrected))
      return page({ label: "Open " + corrected.slice(1).replaceAll("/", " "), href: corrected }, "Did you mean this reading address?", correctedParent);
    return page(correctedParent, "Did you mean " + correctedParent.label + "?");
  }
  const parent = siteChoices.filter(c => path.startsWith(c.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
  if (parent && (!path.startsWith("/quran/") && !path.startsWith("/sharh/") || ["/quran/notebook", "/quran/settings", "/quran/review"].includes(parent.href)))
    return page(parent, "This page could not be found.", books);
}

// Catalog hrefs carry the public slug, scope and (for Mushafs) edition.
async function readerDestination(href: string) {
  if (!/^\/[\w.:-]+(?:\/[\w.:-]+)*$/.test(href)) return false;
  const data = await load("/pages" + href + "?limit=1").catch(() => undefined);
  return !!(data?.book || data?.canonicalHref || data?.lines);
}

export async function bookSuggestion(alias: string, suffix: string, groups: readonly string[], epub = false) {
  if (!/^[a-z][\w-]{2,79}$/i.test(alias)) return;
  const catalogs = await Promise.all(groups.map(key => load(catalogPath(key)).catch(() => undefined)));
  if (catalogs.some(c => !c)) return;
  const choices: Candidate[] = catalogs.flatMap(c => c!.books.filter((b: Row) => !epub || b.type !== "dictionary").map((b: Row) => ({
    href: epub ? "/epub/" + encodeURIComponent(b.alias) : b.href,
    label: b.shortName_en || b.name_en || b.alias,
    keys: [b.alias, ...(b.type === "mushaf" ? [] : [b.href.split("/").at(-1)])],
  })));
  const candidate = unique(alias, choices);
  if (!candidate) return;
  const browse = { label: (epub ? "Read " : "Open ") + candidate.label, href: candidate.href };
  const message = "Did you mean " + candidate.label + "?";
  if (!epub && !candidate.href.includes("?") && /^(?:[:/][\w.:-]+)+$/.test(suffix)) {
    const href = candidate.href + suffix;
    if (await readerDestination(href)) {
      const reference = suffix.slice(1).replace(/^(?:quran|passage):/, "").replaceAll("/", candidate.href.startsWith("/quran/tafsir/") ? ":" : ".");
      return page({ label: "Open " + candidate.label + " " + reference, href }, message, browse);
    }
  }
  return page(browse, message, books);
}

import { load, type Row } from "../../shared/data";
import { shareRows } from "./share-rows";

export function studyAddress(path: string) {
  const verse = path.match(
    /^\/(?:quran\/(?!tafsir\/|translations\/)([^/]+)\/)?(?:quran|passage):(\d+):(\d+)(?:-(\d+))?$/,
  );
  const section = path.match(
    /^\/quran\/(?:(?!tafsir\/|translations\/|page\/)([^/\d][^/]*)\/)?(\d+)\/(\d+)(?:\/(\d+))?$/,
  );
  if (verse)
    return {
      surah: +verse[2],
      work: verse[1],
      start: +verse[3],
      end: +(verse[4] || verse[3]),
    };
  if (section)
    return {
      surah: +section[2],
      work: section[1],
      section: +section[3],
      child: Number(section[4]) || undefined,
    };
}

export const ayahNumber = (ref: string) => Number(ref.split(":")[1]);
export const headingPath = (h: Row) =>
  [h.h1, h.h2, h.h3].slice(0, h.level).map(Number).join("/");
export const verseRange = (start: string, end: string) =>
  start === end ? start : start + "-" + ayahNumber(end);

export async function loadStudyWords(surah: number, first: number, last: number) {
  const words: Record<number, Row[]> = {};
  const corpus = await load(`/reader/quran/study-words/${surah}/${first}/${last}`)
    .catch(() => ({ items: [] }));
  for (const row of corpus.items) (words[row.ayah] ??= []).push(row);
  return words;
}

export async function loadStudy(path: string, alias: string) {
  const address = studyAddress(path)!;
  // Scoped navigation and dialogs must use the edition actually loaded.
  if (address.work) address.work = alias;
  const { surah, work } = address;
  if (address.start != null && address.end! < address.start)
    throw Object.assign(Error("Invalid Quran range"), { status: 416 });
  const prefix = work ? "/quran/" + encodeURIComponent(work) : "";
  const sectionUrl = (parts: string) => (prefix || "/quran") + "/" + parts;
  const outline = await load("/reader/quran/study-outline/" + surah);
  const sections: Row[] = outline.headings.filter((h: Row) => h.level === 2);
  const index = sections.findIndex((h) =>
    address.start != null
      ? ayahNumber(h.start) <= address.start &&
        ayahNumber(h.end) >= address.start
      : Number(h.h2) === address.section,
  );
  if (index < 0)
    throw Object.assign(Error("Passage outside surah"), { status: 416 });
  const parent = sections[index];
  const children: Row[] = outline.headings.filter(
    (h: Row) => h.level === 3 && Number(h.h2) === Number(parent.h2),
  );
  const heading = address.child
    ? children.find((h) => Number(h.h3) === address.child)
    : parent;
  if (!heading)
    throw Object.assign(Error("Unknown passage heading"), { status: 404 });
  const start = heading.start;
  const end = surah + ":" + Math.max(ayahNumber(heading.end), address.end ?? 0);
  const range = verseRange(start, end);
  const [source, translations, words] = await Promise.all([
    shareRows("/pages/quran:" + range),
    shareRows("/pages/quran/" + encodeURIComponent(alias) + "/quran:" + range),
    loadStudyWords(surah, ayahNumber(start), ayahNumber(end)),
  ]);
  const { previousChapter, nextChapter } = outline;
  const chapterLink = (chapter: Row | undefined) =>
    chapter && { ...chapter, path: sectionUrl(Number(chapter.h1) + "/1") };
  const childIndex = children.indexOf(heading);
  const previousChild =
    childIndex > 0 && sectionUrl(headingPath(children[childIndex - 1]));
  const nextChild =
    childIndex >= 0 &&
    children[childIndex + 1] &&
    sectionUrl(headingPath(children[childIndex + 1]));
  const previous = sections[index - 1];
  const following = sections[index + 1];
  const nextUrl = following
    ? sectionUrl(headingPath(following))
    : surah < 114
      ? sectionUrl(surah + 1 + "/1")
      : undefined;
  const previousUrl = previous
    ? sectionUrl(headingPath(previous))
    : previousChapter &&
      sectionUrl(surah - 1 + "/" + Number(previousChapter.lastSection));
  const verseUrl = (ref: string) => prefix + "/quran:" + ref;
  const prevVerse =
    address.start != null &&
    (address.start > (surah === 1 ? 0 : 1)
      ? surah + ":" + (address.start - 1)
      : previousChapter?.end);
  const nextVerse =
    address.end != null &&
    (address.end < ayahNumber(outline.chapter.end)
      ? surah + ":" + (address.end + 1)
      : surah < 114 && surah + 1 + ":1");
  return {
    path,
    address,
    chapter: outline.chapter as Row,
    parent,
    heading,
    focusHeading:
      children.find(
        (h) =>
          address.start != null &&
          ayahNumber(h.start) <= address.start &&
          ayahNumber(h.end) >= address.start,
      ) || heading,
    sections,
    headings: outline.headings as Row[],
    children,
    prefix,
    groups: address.child ? [heading] : children.length ? children : [parent],
    source: source.items,
    words,
    translations: translations.items,
    book: translations.book!,
    nextUrl: nextChild || nextUrl,
    previousUrl: previousChild || previousUrl,
    previousChapter: chapterLink(previousChapter),
    nextChapter: chapterLink(nextChapter),
    previous:
      address.start != null
        ? prevVerse && verseUrl(prevVerse)
        : previousChild || previousUrl,
    next:
      address.start != null
        ? nextVerse && verseUrl(nextVerse)
        : nextChild || nextUrl,
  };
}

export type StudyPage = Awaited<ReturnType<typeof loadStudy>>;

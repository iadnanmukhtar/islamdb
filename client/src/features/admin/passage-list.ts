import { passageTitleLimit, type PassageHeading, type PassageOutline } from "../../../../shared/quran-passages.js";
import { draftIds, passageGroups } from "./passage-draft.js";

type Outline = Pick<PassageOutline, "first" | "last" | "headings">;
type Entry = Pick<PassageHeading, "level" | "start" | "end"> & {
  line: number;
  en: string;
  original?: PassageHeading;
};

export const passagePrefix = /^([ \t]*)-[ \t]+(0|[1-9]\d*)(?=[ \t]|$)/;

export function passageList(headings: PassageHeading[]) {
  return headings.map(h => (h.level === 3 ? "  " : "") + "- " + h.start +
    (h.title_en ? " " + h.title_en : "")).join("\n");
}

// Match against the draft on entry. Arabic titles and database identities
// stay with the headings and never appear in the source text.
function resolveHeadings(entries: Entry[], previous: PassageHeading[]): PassageHeading[] {
  const available = new Set(previous);
  function pair(entry: Entry, original: PassageHeading) {
    entry.original = original;
    available.delete(original);
  }
  const sameStart = (e: Entry, h: PassageHeading) => e.level === h.level && e.start === h.start;
  for (const entry of entries) {
    const same = previous.find(h => sameStart(entry, h) && (!entry.en || entry.en === h.title_en));
    if (same) pair(entry, same);
  }
  // A unique title can follow a move, including a promotion. Reserve
  // unchanged rows above first so duplicates cannot take a sibling's ID.
  for (const sameLevel of [true, false]) {
    const byTitle = (e: Entry, h: PassageHeading) =>
      (!sameLevel || e.level === h.level) && e.en === h.title_en;
    for (const entry of entries) {
      if (entry.original || !entry.en) continue;
      const matches = [...available].filter(h => byTitle(entry, h));
      if (matches.length === 1 && !entries.some(e => e !== entry && !e.original && byTitle(e, matches[0])))
        pair(entry, matches[0]);
    }
  }
  for (const entry of entries) {
    if (entry.original) continue;
    const old = [...available].find(h => sameStart(entry, h));
    if (old) pair(entry, old);
  }
  // A batch of simultaneous renames and boundary shifts can keep its
  // identities when the siblings stay in order and their ranges overlap.
  function preserveSlots(next: Entry[], prior: PassageHeading[]) {
    if (next.length !== prior.length) return;
    const one = next.filter(e => !e.original).length === 1;
    const aligned = next.every((e, i) => e.original ? e.original === prior[i] :
      available.has(prior[i]) && e.start <= prior[i].end && e.end >= prior[i].start);
    next.forEach((entry, i) => {
      if (!entry.original && (!entry.en || one || aligned) && available.has(prior[i])) pair(entry, prior[i]);
    });
  }
  const before = passageGroups(previous);
  const after = passageGroups(entries);
  preserveSlots(after.map(g => g.head), before.map(g => g.head));
  for (const { head, children } of after) {
    const parent = before.find(g => g.head === head.original);
    if (parent) preserveSlots(children, parent.children);
  }
  for (const entry of entries) {
    if (entry.original || entry.en) continue;
    const old = [...available].find(h => h.level !== entry.level && h.start === entry.start);
    if (old) pair(entry, old);
  }
  const nextId = draftIds(previous);
  return entries.map(({ start, end, level, original, en }) => ({
    id: original?.id ?? nextId(), level, start, end,
    title_en: en || original?.title_en || "", title: original?.title ?? "",
  }));
}

function fail(line: number, message: string): never {
  throw Error("Line " + line + " · " + message);
}

export function parsePassageList(text: string, draft: Outline) {
  if (text.length > 1_000_000) throw Error("This list is too long for one surah.");
  const rows: Entry[] = [];
  let header = false;
  let indent = 0;
  for (const [index, raw] of text.split(/\r\n?|\n/).entries()) {
    const line = index + 1;
    const value = raw.trimEnd();
    if (!value) continue;
    if (!rows.length && !header && value === "#") {
      header = true;
      continue;
    }
    const match = passagePrefix.exec(value);
    if (!match) fail(line, "Use a dash, starting ayah and English title, like “- 1 Guidance”.");
    const [prefix, pad, ayah] = match;
    const en = value.slice(prefix.length).trimStart();
    const start = Number(ayah);
    if (start < draft.first || start > draft.last)
      fail(line, "Enter a starting ayah from " + draft.first + " to " + draft.last + ".");
    if (en.length > passageTitleLimit) fail(line, "Titles can have up to " + passageTitleLimit + " characters.");
    // A title authored in Visual can itself begin with a dash and number.
    if (/^[-–—]\s*\d+\b/.test(en) && !draft.headings.some(h => h.title_en.trim() === en))
      fail(line, "Enter only the starting ayah. The end is automatic.");
    if (pad) {
      if (!rows.length) fail(line, "Start with an unindented section.");
      if (pad !== "\t" && pad !== "  " && pad !== "    ")
        fail(line, "Indent passages once with Tab or two spaces.");
      if (pad !== "\t") {
        if (indent && indent !== pad.length) fail(line, "Use the same indentation for all passages in this section.");
        indent = pad.length;
      }
    } else indent = 0;
    rows.push({ level: pad ? 3 : 2, start, en, line, end: draft.last });
    if (rows.length > 2 * (draft.last - draft.first + 1)) fail(line, "There are too many headings for this surah.");
  }
  if (!rows.length) fail(1, "Enter at least one section.");

  function ranges(entries: Entry[], first: number, last: number, kind: string) {
    if (entries[0].start !== first)
      fail(entries[0].line, "The first " + kind + " must start at ayah " + first + ".");
    entries.forEach((row, i) => {
      if (i && row.start <= entries[i - 1].start)
        fail(row.line, "Start each " + kind + " at a later ayah than the previous one.");
      if (row.start > last) fail(row.line, "This passage must start within its section, ending at ayah " + last + ".");
      row.end = (entries[i + 1]?.start ?? last + 1) - 1;
    });
  }
  const groups = passageGroups(rows);
  ranges(groups.map(g => g.head), draft.first, draft.last, "section");
  for (const { head, children } of groups) {
    if (children.length) ranges(children, head.start, head.end, "passage");
  }
  return { headings: resolveHeadings(rows, draft.headings), lines: rows.map(row => row.line) };
}

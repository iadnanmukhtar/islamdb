// H2s appear in ayah order. Each H3 immediately follows its parent or a sibling.
// The server derives the numeric TOC paths from this order, never from client IDs.
export type PassageHeading = {
  id: string;
  level: 2 | 3;
  start: number;
  end: number;
  title: string;
  title_en: string;
};
export type PassageOutline = {
  first: number;
  last: number;
  revision: string;
  headings: PassageHeading[];
};

export const passageTitleLimit = 1000;

export function validatePassages(headings: unknown, first: number, last: number): string {
  if (!Array.isArray(headings) || !headings.length || headings.length > 2 * (last - first + 1))
    return "Each surah needs at least one passage and each heading needs at least one ayah.";
  const ids = new Set<string>();
  let parent: PassageHeading | undefined;
  let childEnd: number | undefined;
  for (const row of headings) {
    if (!row || typeof row.id !== "string" || !/^(?:[1-9]\d{0,19}|new-\d{1,20})$/.test(row.id) ||
        ids.has(row.id) || (row.level !== 2 && row.level !== 3))
      return "Invalid or repeated passage heading.";
    ids.add(row.id);
    if (typeof row.title !== "string" || typeof row.title_en !== "string" ||
        row.title.length > passageTitleLimit || row.title_en.length > passageTitleLimit)
      return "Enter titles of at most " + passageTitleLimit + " characters.";
    if (!row.title.trim() && !row.title_en.trim())
      return "Enter an English or Arabic title for the heading at ayah " + row.start + ".";
    if (!Number.isInteger(row.start) || !Number.isInteger(row.end) ||
        row.start < first || row.end > last || row.start > row.end)
      return "Enter a valid range between ayat " + first + " and " + last + ".";
    if (row.level === 2) {
      if (childEnd != null && childEnd !== parent?.end)
        return "Subsections must cover their entire passage.";
      if (row.start !== (parent ? parent.end + 1 : first))
        return "Passages must be consecutive with no gaps or overlaps.";
      parent = row;
      childEnd = undefined;
    } else {
      if (!parent || row.start !== (childEnd == null ? parent.start : childEnd + 1) || row.end > parent.end)
        return "Subsections must be consecutive and stay within their passage.";
      childEnd = row.end;
    }
  }
  return parent?.end === last && (childEnd == null || childEnd === last)
    ? "" : "The final range must end at ayah " + last + ".";
}

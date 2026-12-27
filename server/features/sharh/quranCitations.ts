import { parseRef, quranStudyPath } from "@hadithdb/quran-review-core";

const internalLink = /(?<!!)\[([^\[\]\n]+)\]\((?:https:\/\/(?:quran\.islamunlocked\.com|hadithunlocked\.com))?\/quran\/(\d+)[/:#](\d+)(?:-(\d+))?\)/g;
const verseLabel = /(?:^|\s)(\d+):(\d+)(?:[–-](\d+))?$/;

export function normalizeSharhCitations(text: string) {
  return text.replace(internalLink, (link, label, surah, start, end) => {
    // /quran/2/3 can be a Study section. Only rewrite a matching verse citation.
    const ref = verseLabel.exec(label);
    if (!ref || ref[1] !== surah || ref[2] !== start) return link;

    // Some links target only the first ayah of the range in the label.
    const last = ref[3];
    if (end && end !== last) return link;
    if (last && (!parseRef(surah, last) || Number(last) < Number(start))) return link;

    const path = quranStudyPath(surah + ":" + start);
    if (!path) return link;
    return `[${label}](https://quran.islamunlocked.com${path}${last ? "-" + last : ""})`;
  });
}

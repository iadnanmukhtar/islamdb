import { latinReferenceDigits } from "../../../shared/dictionary-commentary.js";
import { dictionaryKey } from "../../../shared/dictionary-key.js";
import { digits } from "../../../shared/verse-script.js";

export const referenceQuery =
  "SELECT h1 AS num, title, title_en, surah_ayahs AS ayahs FROM toc WHERE bookId=0 AND level=1 ORDER BY h1";

type Chapter = { num: number; title: string; title_en?: string; ayahs: number };
const nameKey = (s: string) => dictionaryKey(s).replace(/[إأ]/g, "ا");

// The source includes its section title in the morphology text. Keep the
// vocalized headword and the colon that introduces its analysis.
export function morphologyBody(text: string) {
  return text.replace(/^\s*التحليل\s+الصرفي\s*:\s*/u, "");
}

export function dictionaryReferences(rows: Chapter[]) {
  const chapters = rows.map((r) => ({
    ...r,
    num: Number(r.num),
    title: dictionaryKey(r.title),
  }));
  const byName = new Map(chapters.map((r) => [nameKey(r.title), r]));
  const chapterPattern = chapters
    .map((r) => r.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const namedNumber = new RegExp(
    String.raw`(?<![ء-ي])([وف]?)(${chapterPattern})(?:\s+(?:في آيتين|في آيتي الصيام))?\s*\((?:الآية )?([0-9٠-٩]+(?:[،و–\s-]+[0-9٠-٩]+)*)\)((?:\s*و\([٠-٩0-9]+\))*)`,
    "gu",
  );
  const explicitSurah = new RegExp(
    String.raw`سورة (${chapterPattern})(?![ء-ي])`,
    "gu",
  );
  const byNumber = new Map(chapters.map((r) => [r.num, r]));
  if (byNumber.has(78)) byName.set("عم", byNumber.get(78)!);
  function label(ref: string) {
    if (!/^\d+:\d+$/.test(ref)) return;
    const [s, a] = ref.split(":").map(Number);
    const chapter = byNumber.get(s);
    if (!chapter || !Number.isInteger(a) || a < 1 || a > chapter.ayahs) return;
    return chapter.title + " " + digits(s) + ":" + digits(a);
  }
  // Only interpret named citations. Bare page numbers, book volumes and
  // ambiguous references must remain exactly as supplied.
  function citation(raw: string): string {
    const reversed = /^([٠-٩0-9]+)\s*-\s*([^\d٠-٩]+)$/u.exec(raw);
    if (reversed) return citation(reversed[2] + ": " + reversed[1]);
    let current: Chapter | undefined;
    return raw
      .split(/(\s*[-–،]\s*|\s+و(?=[٠-٩0-9]))/u)
      .map((part) => {
        const m = /^(و?)(?:سورة\s+)?(.*?)(?:\s*[:/؛]\s*|\s+)([٠-٩0-9]+)$/u.exec(
          part,
        );
        if (m) current = byName.get(nameKey(m[2]));
        else if (!/^[٠-٩0-9]+$/u.test(part)) return part;
        if (!current) return part;
        const value = label(
          current.num + ":" + latinReferenceDigits(m?.[3] ?? part),
        );
        return value ? (m?.[1] ?? "") + value : part;
      })
      .join("");
  }
  function normalize(text: string) {
    // Checked against 8:15 and 15:83. Limit corrections to these quotations.
    text = text.replace(/(﴿فأخذتهم الصيحة﴾\s*)\[الحج: 83\]/gu, "$1[الحجر: 83]");
    text = text.replace(
      /(فلا تولوهم الأدبار\s*\{?\s*)\[الأنفال: 150\]/gu,
      "$1[الأنفال: 15]",
    );
    // Preserve surrounding prose. Use an implicit chapter only when the
    // passage explicitly identifies one surah and refers to its numbered ayat.
    const named = new Set(
      Array.from(text.matchAll(explicitSurah), (m) => m[1]),
    );
    if (named.size === 1) {
      const [chapter] = named;
      text = text.replace(
        /((?:آية|الآية الأولى|الآية الثانية|آية العدة|آية الوصية) )\(([٠-٩0-9]+)\)/gu,
        (whole, prefix, n) => {
          const ref = citation(chapter + ": " + n);
          return /[٠-٩]+:[٠-٩]+/u.test(ref) ? prefix + "(" + ref + ")" : whole;
        },
      );
    }
    text = text.replace(namedNumber, (whole, join, name, numbers, more) => {
      const values = numbers + more.replace(/[()]/g, "").replace(/\s*و/g, " و");
      const result = citation(name + " " + values);
      if (!/[٠-٩]+:[٠-٩]+/u.test(result)) return whole;
      const prose = whole
        .slice(join.length + name.length, whole.indexOf("("))
        .trim();
      return prose
        ? join + name + " " + prose + " (" + result + ")"
        : join + result;
    });
    text = text.replace(
      /\]\s*([ء-ي ]+):\s*([0-9٠-٩]+)\s*\[/gu,
      (whole, chapter, n) => {
        const ref = label(
          byName.get(nameKey(chapter))?.num + ":" + latinReferenceDigits(n),
        );
        return ref ? "[" + ref + "]" : whole;
      },
    );
    return text.replace(
      /([([])([^()[\]]{1,150})([)\]])/gu,
      (full, open, inner, close) => {
        if (!/[٠-٩0-9]/.test(inner)) return full;
        return (
          open + inner.replace(inner.trim(), citation(inner.trim())) + close
        );
      },
    );
  }
  function normalizeEntry(entry: Record<string, any>) {
    if (entry.morphology) entry.morphology = morphologyBody(entry.morphology);
    for (const k of ["arabic", "morphology", "gloss"])
      if (entry[k]) entry[k] = normalize(entry[k]);
    for (const k of ["contexts", "commentary", "sources"])
      if (entry[k]) entry[k] = entry[k].map(normalize);
    for (const q of entry.scholars || []) q.text = normalize(q.text);
    if (entry.statistics)
      entry.statistics = entry.statistics.map((s: string) =>
        s.replace(
          /^((?:أول|آخر) ورود)\s*(.+)$/u,
          (_, prefix, body) => prefix + " " + citation(body),
        ),
      );
    return entry;
  }
  function chapter(ref: string) {
    const row = byNumber.get(Number(ref.split(":")[0]));
    if (row) return { h1: row.num, title_en: row.title_en, end: row.num + ":" + row.ayahs };
  }
  return { label, chapter, normalize, normalizeEntry };
}

import { pageConcordance, type Anchor } from "./qiraat-index.js";

export type Excerpt = { page: number; kind: string; text: string; summary?: string };
type Page = { page: number; farsh: string[]; usul: string[]; markdown?: string };
// Vowels can be the entire difference between two readings.
const key = (text: string) => text.normalize("NFC").replace(/[\sـ،.:؛]+/gu, "");

export function additionalNotes(notes: Excerpt[], lines: string[]) {
  const existing = new Set(lines.map(key));
  return notes.filter(note => {
    const body = note.text.replace(/^[٠-٩0-9،,\sـ–-]*\([^()]+\)\s*:?/u, "");
    return !existing.has(key(note.text)) && !existing.has(key(body));
  });
}

// Keep the complete passage. A parenthesis in the explanation may be a
// comparison with another verse, not a second location for this rule.
export function indexExcerpts(page: Page, words: Anchor[]) {
  const find = pageConcordance(words);
  const result = new Map<string, Excerpt[]>();
  const sections = page.markdown
    ? [["ملاحظات", page.markdown.split(/\n+/)]] as const
    : [["الفرش", page.farsh], ["الأصول", page.usul]] as const;
  for (const [kind, lines] of sections) {
    const passages: string[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line === "من الأصول" || /^سورة/.test(line)) continue;
      if (passages.length && !/^(?:[٠-٩0-9(]|الممال|المدغم|من الأصول|\*\*)/.test(line)
          && !/[.؟!]$/.test(passages.at(-1)!)) passages[passages.length-1] += " " + line;
      else passages.push(line);
    }
    for (const text of passages) {
      const quotes = find(text);
      const refs = new Set<string>();
      for (const [index, quote] of quotes.entries()) {
        if (index && !/^(الممال|المدغم)/.test(text) && !/[-ـ–]\s*$/.test(text.slice(0,text.indexOf(quote.quote)))) continue;
        const hits = quote.hits;
        if (hits.length !== 1 && !/معاً|معا|الممال|المدغم/.test(text)) continue;
        for (const hit of hits) {
          if (hit.some(ref => ref.split(":").slice(0,2).join(":") !== hit[0].split(":").slice(0,2).join(":"))) continue;
          for (const ref of hit) refs.add(ref);
        }
      }
      // Reviewed OCR and continuation exceptions in the printed page 18.
      if (page.page === 10 && !page.markdown) {
        if (text.startsWith("٦٢") && text.includes("ابِئِينَ")) refs.add("2:62:7");
        if (text.startsWith("٦٥")) for (const pos of [11,12]) refs.add("2:65:" + pos);
        if (text.startsWith("٦٨") && text.includes("بِكْرٌ")) refs.add("2:68:17");
        if (text.startsWith("الممال")) refs.add("2:62:6");
      }
      for (const ref of refs) {
        const excerpts = result.get(ref) ?? [];
        if (excerpts.some(e => key(e.text) === key(text))) continue;
        const excerpt: Excerpt = { page: page.page, kind, text };
        if (!page.markdown && page.page === 10 && ref === "2:67:13")
          excerpt.summary = "إسكان الزاي مع الهمز لغة تميم وأسد وقيس. وعند الوقف بالنقل تُنقل حركة الهمزة إلى الزاي وتُحذف الهمزة، فتصير الزاي مفتوحة بعدها ألف.";
        excerpts.push(excerpt);
        result.set(ref, excerpts);
      }
    }
  }
  return result;
}

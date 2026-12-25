import { headings, warning, notice, original } from "./surah-sections.mjs";
// node --import tsx scripts/stage-surah-intros.mjs surahs.json.gz [offline-export.json]
// Read-only review. Output stays in ignored var/surah-review.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { load } from "cheerio";

const [, , file, snapshot] = process.argv;
const bytes = readFileSync(file);
const dump = JSON.parse(gunzipSync(bytes));
const sha256 = createHash("sha256").update(bytes).digest("hex");
const dir = "var/surah-review";
const backup = dir + "/original-" + sha256 + ".json";
async function articles() {
  if (snapshot) return JSON.parse(readFileSync(snapshot));
  const { pool, rows } = await import("../server/db.ts");
  try {
    return await rows(`SELECT t.id,t.h2,t.title,t.title_en,t.intro,
      (SELECT COUNT(DISTINCT h.num) FROM hadiths h WHERE h.bookId=b.id
        AND h.num LIKE CONCAT(CAST(t.h2 AS UNSIGNED),':%')
        AND CAST(SUBSTRING_INDEX(h.num,':',-1) AS UNSIGNED)>0) ayahs
      FROM toc t JOIN books b ON b.id=t.bookId
      WHERE b.alias='quran' AND t.h1=0 AND t.level=2 ORDER BY t.h2`);
  } finally {
    await pool.end();
  }
}
const saved = await articles();
// After import, rebuild the same edition from the archived e-Quran text.
// Apply still compares live rows against both versions before any write.
if (!snapshot && existsSync(backup)) {
  const originals = JSON.parse(readFileSync(backup));
  assert.deepEqual(
    originals.map((r) => r.id),
    saved.map((r) => r.id),
  );
  saved.forEach((row, i) => (row.intro = originals[i].intro));
}
assert.equal(saved.length, 114);
assert.equal(dump.data.length, 114);
assert.equal(
  saved.reduce((sum, r) => sum + Number(r.ayahs), 0),
  6236,
);

const prefixes = {
  "لماذا سميت": "asmaoha",
  "التعريف بسورة": "definition",
  "ما ورد في فضل": "grace",
  "موضوعات سورة": "topics",
  "مضمون سورة": "contents",
  "ما ورد في أسباب": "revelation",
  "أسباب نزول": "revelation",
};

function extract(intro, n) {
  const sections = [];
  for (const part of intro.split(/\n\n(?=### )/)) {
    const [title, ...body] = part.split("\n\n");
    const key = Object.entries(prefixes).find(([prefix]) =>
      title.startsWith("### " + prefix),
    )?.[1];
    assert(key && body.length, n + " " + title);
    const source =
      key === "contents"
        ? "madm"
        : title.startsWith("### أسباب")
          ? "noz"
          : "tareef";
    const caution = body.at(-1) === warning;
    if (caution) body.pop();
    sections.push({
      key,
      title: title.slice(4),
      body,
      caution,
      url: `https://e-quran.com/${source}${n}.html`,
    });
  }
  assert.equal(original(sections), intro);
  return sections;
}
function plain(html) {
  const $ = load(String(html ?? ""));
  $("style,script,xml").remove();
  $("br").replaceWith("\n");
  $("p,li,div").before("\n").after("\n");
  return $("body")
    .text()
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
}
function digits(s) {
  return s.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632));
}
function norm(s) {
  return digits(s.normalize("NFD"))
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
}
function outline(lines, total, issues) {
  const ranges = [],
    covered = new Set();
  for (const [line, text] of lines.entries()) {
    const input = digits(text);
    if (/^ينظر/.test(input)) continue;
    const pattern = /\(\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*\)/g;
    for (const m of input.matchAll(pattern)) {
      const from = +m[1],
        to = +(m[2] ?? m[1]);
      const valid = from >= 1 && to >= from && to <= total;
      const range = { line, from, to, valid };
      if (!valid) issues.push("Invalid " + from + "–" + to);
      else {
        for (let i = from; i <= to; i++) covered.add(i);
      }
      ranges.push(range);
    }
    if (/\d\s*[-–—]\s*\d/.test(input.replace(pattern, "")))
      issues.push("Check numbers in topic line " + (line + 1));
  }
  const valid = ranges.filter((r) => r.valid);
  for (const r of valid) {
    const parents = valid.filter(
      (p) => p.from <= r.from && r.to <= p.to && p.to - p.from > r.to - r.from,
    );
    if (parents.length)
      r.parentLine = parents.sort(
        (a, b) => a.to - a.from - (b.to - b.from),
      )[0].line;
    for (const p of valid) {
      if (p === r) continue;
      if (p.from === r.from && p.to === r.to)
        issues.push("Repeated range " + r.from + "–" + r.to);
      if (p.from < r.from && r.from <= p.to && p.to < r.to)
        issues.push(
          "Overlap " + p.from + "–" + p.to + " / " + r.from + "–" + r.to,
        );
    }
  }
  if (!ranges.length)
    issues.push(lines.length ? "Prose outline" : "No Quranpedia outline");
  else if (covered.size < total)
    issues.push(
      "Uncovered " +
        Array.from({ length: total }, (_, i) => i + 1)
          .filter((i) => !covered.has(i))
          .join(", "),
    );
  return ranges;
}
function compare(sections, qp, issues) {
  const matches = [];
  const normalized = Object.entries(qp).map(([key, lines]) => [
    key,
    lines.map(norm),
  ]);
  for (const s of sections) {
    for (const [i, a] of s.body.entries()) {
      const paragraph = norm(a);
      const words = paragraph.split(" ");
      if (words.length < 6) continue;
      const phrases = words
        .slice(5)
        .map((_, j) => words.slice(j, j + 6).join(" "));
      for (const [key, lines] of normalized)
        for (const [j, target] of lines.entries()) {
          const phrase = phrases.find((p) =>
            (" " + target + " ").includes(" " + p + " "),
          );
          if (phrase)
            matches.push({
              heading: s.title,
              i,
              key,
              j,
              phrase,
              exact: paragraph === target,
            });
        }
    }
  }
  const definition = sections
    .find((s) => s.key === "definition")
    .body.map(norm);
  const type = definition.join(" ").match(/مكية|مدنية/)?.[0];
  if (!type) issues.push("Check classification");
  else if (type !== norm(qp.surah_type[0]))
    issues.push("Classification " + type + " / " + qp.surah_type[0]);
  return matches;
}
const records = saved.map(({ intro, h2, ayahs, ...article }, i) => {
  const n = i + 1,
    total = Number(ayahs),
    issues = [];
  const { surah, information } = dump.data[i];
  assert.equal(+h2, n);
  assert.equal(+surah, n);
  assert.equal(+information.surah_number.value, n);
  const sections = extract(intro, n);
  const qp = Object.fromEntries(
    Object.entries(information).map(([k, v]) => [
      k,
      Array.isArray(v)
        ? v.map((c) => c.title + " — " + c.value)
        : plain(v?.value),
    ]),
  );
  const kufi = information.ayahs_count.find((c) => c.title.includes("الكوفي"));
  if (+kufi.value !== total)
    issues.push("Kufi " + kufi.value + " vs reader " + total);
  if (!qp.purposes.length) issues.push("No Quranpedia objectives");
  const ranges = outline(qp.topics, total, issues);
  const matches = compare(sections, qp, issues);
  return {
    n,
    ...article,
    total,
    sections,
    information,
    qp,
    ranges,
    issues: [...new Set(issues)],
    matches,
  };
});
mkdirSync(dir, { recursive: true });
const save = (name, text) => writeFileSync(dir + "/" + name, text);
save(
  "stage.json",
  JSON.stringify(
    {
      license: dump.license,
      sha256,
      records,
    },
    null,
    2,
  ),
);
const source = "https://quranpedia.net/dumps/surahs.json.gz";

function sample(r) {
  const out = [
    `# سورة ${r.title} · ${r.title_en}`,
    `مسودة للمراجعة · [المقدمة الحالية](https://quran.islamunlocked.com/quran/introduction/${r.n}) · [الموسوعة القرآنية](${source}) ${dump.license.version}`,
    `بحسب الموسوعة القرآنية · ${r.qp.surah_type} · ترتيب النزول ${r.qp.descent} · عدد الألفاظ ${r.qp.words_count}`,
    `عدد الآيات في القارئ ${r.total} · ترتيب المصحف ${r.n}`,
  ];
  if (r.issues.length) out.push("> Editorial review — " + r.issues.join(" · "));
  for (const [key, title] of Object.entries(headings)) {
    const parts = [];
    const lines = r.qp[key] ?? [];
    if (lines.length) {
      parts.push("### الموسوعة القرآنية");
      for (const [i, line] of lines.entries()) {
        const range =
          key === "topics" && r.ranges.find((x) => x.line === i && x.valid);
        parts.push(
          (range?.parentLine != null ? "↳ " : "") + line.replace(/^\* /, "• "),
        );
      }
    }
    for (const s of r.sections.filter((s) => s.key === key)) {
      const body = s.body.filter((t) => !t.startsWith(notice));
      if (body.length)
        parts.push(`### [${s.title} · المصحف الإلكتروني](${s.url})`, ...body);
    }
    if (parts.length) {
      out.push("## " + title);
      if (["grace", "prophet", "revelation"].includes(key))
        out.push("> " + warning);
      out.push(...parts);
    }
  }
  return out.join("\n\n") + "\n";
}
for (const n of [2, 12, 112]) save(n + ".md", sample(records[n - 1]));
const count = (predicate) => records.filter(predicate).length;
const ranges = records.flatMap((r) => r.ranges);
const matches = records.flatMap((r) => r.matches);
const report = [
  "# Surah introduction review",
  `Production articles · ${saved.length} · ${records.flatMap((r) => r.sections).length} original headings · 6,236 numbered ayahs. [Quranpedia](${source}) · ${dump.license.version}.`,
  "All articles reconstructed exactly after splitting. Source blocks remain separate. No report has been graded or suppressed on the basis of text similarity. Sample drafts omit empty-source notices and move the caution above reports.",
  "## Coverage",
  [
    "Section | Existing headings by surah | Quranpedia | Quranpedia only",
    "---|---:|---:|---:",
    ...Object.entries(headings).map(([k, t]) => {
      const old = (r) =>
        r.sections.some(
          (s) => s.key === k && s.body.some((x) => !x.startsWith(notice)),
        );
      const added = (r) => r.qp[k]?.length;
      return [
        t,
        count(old),
        count(added),
        count((r) => added(r) && !old(r)),
      ].join(" | ");
    }),
  ].join("\n"),
  "## Audit",
  `${ranges.length} references including single ayahs, ${ranges.filter((x) => !x.valid).length} invalid, ${ranges.filter((x) => x.parentLine != null).length} nested. A nested interval is a possible subtopic even if its parent appears later. Repeated ranges can describe several themes. Uncovered ayahs are calculated from valid intervals only.`,
  `The comparison found ${matches.length} paragraph pairs sharing six consecutive normalized words across sources in ${count((r) => r.matches.length)} surahs. ${matches.filter((x) => x.exact).length} pairs match in full after normalization. Shared quotations can trigger a match. Check the excerpts before merging. Classification compares the first explicit Makki or Madani label in the existing definition with Quranpedia. It does not adjudicate disputed views, exceptions or chronology.`,
  [
    "Surah | Article ID | Reader ayahs | References | Shared text pairs | Review flags",
    "---|---:|---:|---:|---:|---",
    ...records.map((r) =>
      [
        r.n + " " + r.title_en,
        r.id,
        r.total,
        r.ranges.length,
        r.matches.length,
        r.issues.join(" · ") || "—",
      ].join(" | "),
    ),
  ].join("\n"),
  "## Shared text for review",
  ...records
    .filter((r) => r.matches.length)
    .map(
      (r) =>
        "### " +
        r.n +
        " " +
        r.title_en +
        "\n\n" +
        r.matches
          .map(
            (m) =>
              `- ${m.heading} ¶${m.i + 1} ↔ ${headings[m.key] ?? m.key} ¶${m.j + 1} — ${m.phrase}${m.exact ? " (full match)" : ""}`,
          )
          .join("\n"),
    ),
];
save("audit.md", report.join("\n\n") + "\n");

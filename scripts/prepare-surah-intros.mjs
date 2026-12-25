// node --import tsx scripts/prepare-surah-intros.mjs
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { load } from "cheerio";
import { renderPassageFields } from "../server/features/reader/renderedPassages.ts";
import { prepare } from "./surah-sections.mjs";
const dir = "var/surah-review/";
const { records, license } = JSON.parse(readFileSync(dir + "stage.json"));
assert.equal(records.length, 114);
const articles = records.map((r, i) => {
  assert.equal(r.n, i + 1);
  const a = prepare(r);
  assert(["مكية", "مدنية"].includes(a.metadata.type));
  assert(Number.isInteger(a.metadata.words) && a.metadata.words > 0);
  const row = { intro: a.intro };
  renderPassageFields(row, ["intro"]);
  const $ = load(row.rendered.intro);
  const anchors = $('a[href^="/quran:"]')
    .map((_, el) => $(el).attr("href"))
    .get();
  assert.deepEqual(
    anchors,
    r.ranges
      .filter((x) => x.valid)
      .map(
        (x) =>
          "/quran:" + r.n + ":" + x.from + (x.from === x.to ? "" : "-" + x.to),
      ),
    String(r.n),
  );
  assert(
    !/undefined|mso-style|<script|quranpedia\.net|المصحف الإلكتروني/i.test(
      a.intro,
    ),
  );
  return a;
});
assert.deepEqual(
  articles.map((a) => a.metadata.order).sort((a, b) => a - b),
  articles.map((a) => a.n),
);
writeFileSync(dir + "prepared.json", JSON.stringify(articles, null, 2));
console.log(
  articles.length,
  "articles",
  articles.reduce(
    (n, a) => n + (a.intro.match(/\]\(\/quran:/g) || []).length,
    0,
  ),
  "linked references",
);
writeFileSync(
  "client/src/features/quran/surah-metadata.json",
  JSON.stringify(
    {
      source: "https://quranpedia.net/dumps",
      version: license.version,
      surahs: Object.fromEntries(articles.map((a) => [a.n, a.metadata])),
    },
    null,
    2,
  ) + "\n",
);

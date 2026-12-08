// Prebuild the same structured documents used by the web reader. Reads one
// report at a time; rerunning skips documents still valid for this corpus.
import { pool, rows } from "../server/db.js";
import { queryRequest } from "../server/slowQuery.js";
import { prepareHadithIndex, publishHadithParts, readHadithIndex, startHadithSnapshot } from "../server/features/hadith/detailIndex.js";
import { loadHadithDetail, loadSimilarHadithCards } from "../server/features/hadith/hadith.js";

async function* references(args: string[]) {
  if ((args.length === 1 && args[0] === "--all") || (args.length === 2 && args[0] === "--book")) {
    for (const table of ["hadiths", "hadiths_virtual"]) {
      let cursor = "0";
      for (;;) {
        const batch = await rows(`SELECT h.id,b.alias,h.num FROM ${table} h JOIN books b ON b.id=h.bookId
          WHERE h.id>? AND h.num IS NOT NULL AND b.hidden=0 AND b.type='hadith' AND COALESCE(b.virtual,0)=?
          ${table === "hadiths_virtual" ? "AND (EXISTS (SELECT 1 FROM hadiths source WHERE source.id=h.hadithId) OR (h.hadithId IS NULL AND NULLIF(h.textActual,'') IS NOT NULL))" : ""}
          ${args[1] ? "AND b.alias=?" : ""} ORDER BY h.id LIMIT 250`,
          [cursor, table === "hadiths" ? 0 : 1, ...args.slice(1)]);
        if (!batch.length) break;
        for (const row of batch) yield [String(row.alias), String(row.num)];
        cursor = String(batch.at(-1)!.id);
      }
    }
    return;
  }
  if (!args.length || args.some(arg => !/^[^/:]+:[^/:]+$/.test(arg)))
    throw Error("Pass hadith references, --book ALIAS, or --all");
  for (const ref of args) yield ref.split(":");
}

let seen = 0, written = 0;
try {
  let prepared = false;
  for await (const [alias, num] of references(process.argv.slice(2))) {
    if (!prepared) {
      await prepareHadithIndex();
      prepared = true;
    }
    const stamp = await startHadithSnapshot();
    const detail = await readHadithIndex<Awaited<ReturnType<typeof loadHadithDetail>>>(alias, num, "detail");
    const current = detail ?? await queryRequest.run({ url: null, freshReader: true }, () => loadHadithDetail(alias, num));
    if (current.book.type !== "hadith") throw Error("Expected a hadith reference: " + alias + ":" + num);
    const number = String(current.item.displayNumber);
    const needsCards = current.similarPath && !await readHadithIndex(alias, number, "similar");
    const similar = needsCards ? await queryRequest.run({url:null, freshReader:true}, () => loadSimilarHadithCards(alias, number)) : undefined;
    const parts = { ...(!detail && {detail:current}), ...(similar && num === number && {similar}) };
    if (Object.keys(parts).length) {
      await publishHadithParts(alias, num, stamp, parts);
      written += Object.keys(parts).length;
    }
    if (similar && num !== number) {
      await publishHadithParts(alias, number, stamp, {similar});
      written++;
    }
    if (++seen % 100 === 0) console.log({ seen, written, reference: alias + ":" + num });
  }
  console.log({ seen, written });
} finally {
  await pool.end();
}

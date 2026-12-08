import { homeReminderCards, homeReminderIds } from "../server/features/library/libraryHome.js";
// Prebuild the same structured documents used by the web reader. Reads one
// report at a time; rerunning skips documents still valid for this corpus.
import { pool, rows } from "../server/db.js";
import { queryRequest } from "../server/slowQuery.js";
import { prepareReaderIndex, publishHomeCards, publishReaderParts, readReaderIndex, startReaderSnapshot } from "../server/features/reader/detailIndex.js";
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
  const args = process.argv.slice(2);
  const homepageOnly = args.length === 1 && args[0] === "--homepage";
  if (homepageOnly || args[0] === "--all") {
    await prepareReaderIndex();
    const stamp = await startReaderSnapshot();
    const ids = await homeReminderIds();
    for (let offset = 0; offset < ids.length; offset += 64) {
      const cards = await homeReminderCards(ids.slice(offset, offset + 64));
      await publishHomeCards(stamp, cards);
      written += cards.length;
    }
    await publishReaderParts("home", "eligible", stamp, {membership:ids});
    console.log({homepageCards:written});
  }
  let prepared = false;
  for await (const [alias, num] of homepageOnly ? [] : references(args)) {
    if (!prepared) {
      await prepareReaderIndex();
      prepared = true;
    }
    const stamp = await startReaderSnapshot();
    const detail = await readReaderIndex<Awaited<ReturnType<typeof loadHadithDetail>>>(alias, num, "detail");
    const current = detail ?? await queryRequest.run({ url: null, freshReader: true }, () => loadHadithDetail(alias, num));
    if (current.book.type !== "hadith") throw Error("Expected a hadith reference: " + alias + ":" + num);
    const number = String(current.item.displayNumber);
    const needsCards = current.similarPath && !await readReaderIndex(alias, number, "similar");
    const similar = needsCards ? await queryRequest.run({url:null, freshReader:true}, () => loadSimilarHadithCards(alias, number)) : undefined;
    const parts = { ...(!detail && {detail:current}), ...(similar && num === number && {similar}) };
    if (Object.keys(parts).length) {
      await publishReaderParts(alias, num, stamp, parts);
      written += Object.keys(parts).length;
    }
    if (similar && num !== number) {
      await publishReaderParts(alias, number, stamp, {similar});
      written++;
    }
    if (++seen % 100 === 0) console.log({ seen, written, reference: alias + ":" + num });
  }
  console.log({ seen, written });
} finally {
  await pool.end();
}

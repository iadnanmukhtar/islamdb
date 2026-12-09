// Prebuild the same public documents the reader uses, one passage at a time.
import { pool } from "../server/db.js";
import { prepareReaderIndex } from "../server/features/reader/detailIndex.js";
import { reader } from "../server/features/reader/reader.js";
import tafsir from "../server/features/quran/services/Tafsir.js";
import sharh from "../server/features/sharh/services/Sharh.js";
import { initialize } from "../server/features/study/studyGateway.js";
import { queryRequest } from "../server/slowQuery.js";

const [kind, ...args] = process.argv.slice(2);
async function* paths() {
  if (kind !== "tafsir" && kind !== "sharh") throw Error("Choose tafsir or sharh");
  if (args[0] === "--all" && args.length === 1 || args[0] === "--book" && args.length === 2) {
    let matched = false;
    if (kind === "tafsir") {
      const seen = new Set<string>();
      for (const work of await tafsir.visibleTafsirs()) {
        if (work.source !== "local" || seen.has(work.slug) || args[1] && args[1] !== work.slug && args[1] !== work.alias) continue;
        seen.add(work.slug);
        matched = true;
        for (const row of await tafsir.sitemapPassages(work))
          yield tafsir.passageUrl(work, row.surah, row.ayah, row.endAyah);
      }
    } else {
      for (const work of await sharh.catalog()) {
        if (Number(work.hidden) || args[1] && args[1] !== work.alias) continue;
        matched = true;
        for (const row of await sharh.readerSequence(work))
          yield sharh.passageUrl(work, row.reference, row.kind);
      }
    }
    if (!matched) throw Error("No matching local commentary work");
  } else {
    if (!args.length) throw Error("Pass reader paths, --book ALIAS, or --all");
    yield* args;
  }
}

try {
  await initialize();
  let count = 0;
  for await (const path of paths()) {
    const valid = kind === "tafsir" ? /^\/quran\/tafsir\/[^/?#]+\/quran:\d+:\d+(?:-\d+)?$/ :
      /^\/sharh\/[^/?#]+\/(?:heading\/\d+|[^/:?#]+:[^/?#]+)$/;
    if (!valid.test(path)) throw Error("Invalid commentary passage path: " + path);
    const parts = path.slice(1).split("/").map(decodeURIComponent);
    if (kind === "tafsir" && (await tafsir.resolveTafsir(parts[2]))?.source !== "local")
      throw Error("Expected a local tafsir work: " + path);
    if (!count) await prepareReaderIndex();
    await queryRequest.run({url:null, prebuildReaderIndex:true}, () => reader(parts, {size:25, offset:0}));
    if (++count % 100 === 0) console.log({checked:count, path});
  }
  console.log({checked:count});
} finally {
  await pool.end();
}

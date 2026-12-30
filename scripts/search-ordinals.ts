import type { Index } from "meilisearch";
import { rows } from "../server/db.js";
import { daasAlias, jadwalAlias, irabTitles } from "../server/features/quran/irab.js";
import { bookPriorityRules } from "../server/features/search/hadithIndex.js";
import type { Document } from "../server/features/search/searchService.js";

type Patch = Pick<Document, "id" | "bookOrdinal">;

export async function syncBookOrdinals(index: Index<Document>, dryRun: boolean,
  done: (task: PromiseLike<{ taskUid: number }>) => Promise<void>) {
  const books = await rows("SELECT alias,ordinal FROM books");
  const ordinals = new Map(books.map(b => [b.alias, b.ordinal == null ? null : Number(b.ordinal)]));
  const current = await index.getRankingRules();
  const rules = bookPriorityRules(current);
  const patches: Patch[] = [];
  let offset = 0;
  for (;;) {
    const { results, total } = await index.getDocuments({
      offset, limit: 25000, fields: ["id", "book", "bookOrdinal"],
    });
    for (const doc of results) {
      // Shared reports store their default public location first. Iʿrab
      // sections carry a display title instead of the catalog alias.
      if (doc.id.startsWith("studyNote_") || doc.id.startsWith("article_")) continue;
      const book = Array.isArray(doc.book) ? doc.book[0] : doc.book;
      const alias = doc.id.startsWith("irab_") ? [...irabTitles].find(([,title]) => title === book)?.[0]
        : doc.id.startsWith("study_jadwal_") ? jadwalAlias
        : doc.id.startsWith("study_daas_") ? daasAlias
        : book;
      if (doc.id.startsWith("study_") && alias === book) continue;
      if (!alias) throw Error("Unknown Iʿrab book for " + doc.id);
      const ordinal = ordinals.get(alias);
      if (ordinal === undefined) throw Error("Unknown book for " + doc.id + ": " + alias);
      if (ordinal != null && ordinal !== doc.bookOrdinal)
        patches.push({ id: doc.id, bookOrdinal: ordinal });
    }
    offset += results.length;
    if (offset % 100000 === 0) console.log("Checked", offset, "of", total);
    if (offset >= total) break;
    if (!results.length) throw Error("Incomplete index scan");
  }
  console.log(index.uid, offset, "scanned,", patches.length, "ordinal updates,", rules.join(", "));
  if (dryRun) return;
  // Avoid recreating removed documents or replacing text and reader payloads.
  const batchSize = 200000;
  for (let i = 0; i < patches.length; i += batchSize) {
    await done(index.updateDocuments(patches.slice(i, i + batchSize), { skipCreation: true }));
  }
  if (rules.some((rule, i) => rule !== current[i]) || current.length !== rules.length) await done(index.updateRankingRules(rules));
}

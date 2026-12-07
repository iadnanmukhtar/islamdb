import { canonicalHadithEnabled } from "../../../scripts/config.js";
import { rows } from "../../db.js";
import data from "../../../shared/hadith-toc/canonical.json" with { type: "json" };

export const canonicalTopics = data.topics;
export const canonicalSources = Object.keys(data.sources);

export function projection(virtual: boolean) {
  return virtual ? {
    from: `hadiths_virtual v LEFT JOIN toc vt ON vt.id=v.tocId AND vt.bookId=v.bookId
      LEFT JOIN hadith_toc_canonical vm ON vm.toc_id=vt.id
      LEFT JOIN hadiths h ON h.id=v.hadithId
      LEFT JOIN toc st ON st.id=h.tocId AND st.bookId=h.bookId
      LEFT JOIN hadith_toc_canonical sm ON sm.toc_id=st.id`,
    topic: "COALESCE(vm.topic_id,sm.topic_id)", entry: "v", order: "v.num0,v.ordinal,v.id",
  } : {
    from: `hadiths h LEFT JOIN toc t ON t.id=h.tocId AND t.bookId=h.bookId
      LEFT JOIN hadith_toc_canonical m ON m.toc_id=t.id`,
    topic: "m.topic_id", entry: "h", order: "h.ordinal,h.id",
  };
}

const topicsById = new Map(canonicalTopics.map(t => [t.id, t]));
export function ancestors(id: string) {
  const result: string[] = [];
  for (let key: string | null = id; key; key = topicsById.get(key)?.parent ?? null) result.push(key);
  return result;
}

export async function attachCanonicalPaths(items: Record<string, any>[]) {
  if (!canonicalHadithEnabled) return;
  await Promise.all([false, true].map(async virtual => {
    const group = items.filter(item => !!item.virtualId === virtual);
    if (!group.length) return;
    const entryId = (item: Record<string, any>) => item.virtualId || item.id;
    const ids = [...new Set(group.filter(item => item.canonicalTopic === undefined).map(entryId))];
    const p = projection(virtual);
    const mapped = ids.length ? await rows(
      `SELECT ${p.entry}.id,${p.topic} topic FROM ${p.from} WHERE ${p.entry}.id IN (${ids.map(() => "?")})`, ids,
    ) : [];
    const topics = new Map(mapped.map(row => [String(row.id), row.topic]));
    for (const item of group) {
      const topic = item.canonicalTopic ?? topics.get(String(entryId(item)));
      if (topicsById.has(topic))
        item.canonicalPath = ancestors(topic).reverse().map(id => topicsById.get(id)!);
    }
  }));
}

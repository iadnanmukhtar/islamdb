import { canonicalModel } from "./canonicalModel.js";
import { rows } from "../../db.js";

export function indexCoordinates() {
  return canonicalModel().coordinates;
}

export function projection(virtual: boolean, mode: "topics" | "reports" = "topics", table = "hadiths_virtual") {
  // A virtual heading wins. Only fetch the linked report when its text is
  // requested or when we need its native heading as a fallback.
  const sourceId = mode === "reports" ? "v.hadithId" : "CASE WHEN vm.topic_id IS NULL THEN v.hadithId END";
  return virtual ? {
    from: `${table} v LEFT JOIN toc vt ON vt.id=v.tocId AND vt.bookId=v.bookId
      LEFT JOIN hadith_canonical_assignments vm ON vm.toc_id=vt.id
      LEFT JOIN hadiths h ON h.id=${sourceId}
      LEFT JOIN toc st ON st.id=h.tocId AND st.bookId=h.bookId
      LEFT JOIN hadith_canonical_assignments sm ON sm.toc_id=st.id`,
    topic: "COALESCE(vm.topic_id,sm.topic_id)", entry: "v", order: table === "hadiths_virtual" ? "v.num0,v.ordinal,v.id" : "v.ordinal,v.id",
  } : {
    from: `hadiths h LEFT JOIN toc t ON t.id=h.tocId AND t.bookId=h.bookId
      LEFT JOIN hadith_canonical_assignments m ON m.toc_id=t.id`,
    topic: "m.topic_id", entry: "h", order: "h.ordinal,h.id",
  };
}

export function ancestors(id: string) {
  const result: string[] = [];
  for (let key: string | null = id; key; key = canonicalModel().topicsById.get(key)?.parent ?? null) result.push(key);
  return result;
}

export async function attachCanonicalPaths(items: Record<string, any>[]) {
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
      if (canonicalModel().topicsById.has(topic))
        item.canonicalPath = ancestors(topic).reverse().map(id => canonicalModel().topicsById.get(id)!);
    }
  }));
}

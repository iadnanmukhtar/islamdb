import { rows } from "../../db.js";
import { authoredIntroduction, sources } from "./sources.js";

export type EditScope = Record<
  | "record"
  | "virtual"
  | "intro"
  | "commentary"
  | "sharh"
  | "headingSharh"
  | "books",
  string[]
>;
const ids = (records: Record<string, any>[]) =>
  records.map((r) => String(r.id));
export function combineScopes(...scopes: EditScope[]): EditScope {
  return Object.fromEntries(
    Object.keys(scopes[0]).map((k) => [
      k,
      [...new Set(scopes.flatMap((s) => s[k as keyof EditScope]))],
    ]),
  ) as EditScope;
}

export function emptyEditScope(): EditScope {
  return {
    record: [],
    virtual: [],
    intro: [],
    commentary: [],
    sharh: [],
    headingSharh: [],
    books: [],
  };
}

// Capture both sides of a move or deletion. Old IDs are needed to remove search documents.
export async function editScope(
  kind: string,
  id: string,
  structural = false,
  relatedReports: string[] = [],
): Promise<EditScope> {
  const scope = emptyEditScope();
  if (kind === "grades") {
    scope.record = [...new Set([id, ...relatedReports].filter(key => key !== "0"))];
    for (let i = 0; i < scope.record.length; i += 500) {
      const batch = scope.record.slice(i, i + 500);
      scope.virtual.push(...ids(await rows(
        `SELECT id FROM hadiths_virtual WHERE hadithId IN (${batch.map(() => "?")})`, batch)));
    }
    return scope;
  }
  const seed = {
    book: "books",
    item: "record",
    ayah: "record",
    virtual: "virtual",
    heading: "intro",
    sharh: "sharh",
    headingSharh: "headingSharh",
    commentary: "commentary",
  }[kind] as keyof EditScope;
  if (!seed) throw Error("Unknown index scope");
  scope[seed].push(id);
  for (const report of relatedReports) scope.record.push(report);
  const collect = async (
    key: keyof EditScope,
    sql: string,
    params: string[],
  ) => {
    scope[key].push(...ids(await rows(sql, params)));
  };
  if (seed === "books") {
    for (const [key, table] of [
      ["intro", "toc"],
      ["record", "hadiths"],
      ["virtual", "hadiths_virtual"],
      ["commentary", "hadiths_commentary"],
    ] as const)
      await collect(key, `SELECT id FROM ${table} WHERE bookId=?`, [id]);
    for (const key of ["sharh", "headingSharh"] as const)
      await collect(key, `SELECT s.id FROM ${sources[key].from} WHERE b.id=?`, [
        id,
      ]);
  } else if (seed === "intro") {
    const h = (await rows("SELECT * FROM toc WHERE id=?", [id]))[0];
    if (h?.quran_subdivision && Number(h.bookId) === 0) {
      const bounds = [h.start, h.end].flatMap((ref) =>
        String(ref || "").split(":"),
      );
      if (bounds.length === 4 && bounds.every((n) => /^\d+$/.test(n))) {
        await collect(
          "record",
          `SELECT id FROM hadiths WHERE bookId=0
          AND (h1,numInChapter)>=(?,?) AND (h1,numInChapter)<=(?,?)`,
          bounds,
        );
        await collect(
          "commentary",
          `SELECT id FROM hadiths_commentary
          WHERE (surah,ayahTo)>=(?,?) AND (surah,ayahFrom)<=(?,?)`,
          bounds,
        );
      }
    } else if (h) {
      // Quran structural commands can renumber adjacent passages throughout the surah.
      const depth = structural ? 1 : Number(h.level);
      const where = [
        "bookId=?",
        ...["h1", "h2", "h3"].slice(0, depth).map((f) => f + "=?"),
      ].join(" AND ");
      const args = [h.bookId, h.h1, h.h2, h.h3].slice(0, depth + 1);
      for (const [key, t] of [
        ["record", "hadiths"],
        ["intro", "toc"],
        ["virtual", "hadiths_virtual"],
      ] as const)
        await collect(key, `SELECT id FROM ${t} WHERE ${where}`, args);
      // Publishing or clearing a chapter-zero article renumbers the following
      // article URLs. Structural edits already include this entire chapter.
      if (!structural && Number(h.level) === 2 && Number(h.h1) === 0)
        await collect("intro", `SELECT t.id FROM toc t WHERE t.bookId=? AND ${authoredIntroduction}
          AND (t.h2,t.ordinal,t.id)>(?,?,?)`, [h.bookId,h.h2,h.ordinal,h.id]);
      if (Number(h.bookId) === 0)
        await collect(
          "commentary",
          "SELECT id FROM hadiths_commentary WHERE surah=? AND ayahFrom<=? AND ayahTo>=?",
          [
            h.h1,
            structural ? "999" : String(h.end || "").split(":")[1] || "999",
            structural ? "0" : String(h.start || "").split(":")[1] || "0",
          ],
        );
    }
  }
  async function related(
    from: keyof EditScope,
    to: keyof EditScope,
    sql: string,
  ) {
    const keys = [...new Set(scope[from])];
    for (let i = 0; i < keys.length; i += 500) {
      const batch = keys.slice(i, i + 500);
      await collect(
        to,
        sql.replace("LIST", batch.map(() => "?").join(",")),
        batch,
      );
    }
  }
  await related(
    "sharh",
    "record",
    "SELECT hadith_id id FROM hdith_hadith_sharh WHERE id IN (LIST)",
  );
  await related(
    "headingSharh",
    "intro",
    "SELECT toc_id id FROM hdith_toc_sharh WHERE id IN (LIST)",
  );
  await related(
    "virtual",
    "record",
    "SELECT hadithId id FROM hadiths_virtual WHERE hadithId IS NOT NULL AND id IN (LIST)",
  );
  await related(
    "commentary",
    "record",
    "SELECT DISTINCT hadithId id FROM hadiths_commentary WHERE hadithId IS NOT NULL AND id IN (LIST)",
  );
  await related(
    "record",
    "commentary",
    "SELECT id FROM hadiths_commentary WHERE hadithId IN (LIST)",
  );
  await related(
    "record",
    "virtual",
    "SELECT id FROM hadiths_virtual WHERE hadithId IN (LIST)",
  );
  await related(
    "record",
    "sharh",
    "SELECT id FROM hdith_hadith_sharh WHERE hadith_id IN (LIST)",
  );
  for (const [key, t] of [
    ["record", "hadiths"],
    ["virtual", "hadiths_virtual"],
  ] as const)
    await related(
      key,
      "intro",
      `SELECT DISTINCT tocId id FROM ${t} WHERE tocId IS NOT NULL AND id IN (LIST)`,
    );
  await related(
    "intro",
    "intro",
    `SELECT DISTINCT p.id FROM toc h JOIN toc p ON p.bookId=h.bookId AND p.h1=h.h1 AND p.quran_subdivision IS NULL AND (p.level=1 OR (p.level=2 AND p.h2=h.h2)) WHERE h.id IN (LIST)`,
  );
  await related(
    "intro",
    "headingSharh",
    "SELECT id FROM hdith_toc_sharh WHERE toc_id IN (LIST)",
  );
  return combineScopes(scope);
}

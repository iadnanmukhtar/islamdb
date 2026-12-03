import hadithBilingualPairs from "./services/HadithBilingualPairs.js";
import { rows } from "../../db.js";

// Capture dependencies before the edit, while old labels and source IDs still exist.
// A row without an English grader can inherit one by either source ID or Arabic name.
export async function affectedGradeReports(
  type: "grade" | "grader",
  labels: string[],
  sourceIds: (number | string)[] = [],
) {
  const field = type === "grade" ? "grade" : "grader";
  const conditions: string[] = [],
    params: (number | string)[] = [];
  if (labels.length) {
    conditions.push(`${field} IN (${labels.map(() => "?")})`);
    params.push(...labels);
  }
  if (sourceIds.length) {
    conditions.push(`grader_source_id IN (${sourceIds.map(() => "?")})`);
    params.push(...sourceIds);
  }
  if (!conditions.length) return [];
  const selects = ["SELECT hadith_id id FROM changed"];
  if (type === "grader")
    selects.push(
      "SELECT g.hadith_id FROM hdith_hadith_grades g JOIN (SELECT DISTINCT grader_source_id FROM changed) c USING (grader_source_id) WHERE NULLIF(g.grader_en,'') IS NULL",
      "SELECT g.hadith_id FROM hdith_hadith_grades g JOIN (SELECT DISTINCT grader FROM changed) c USING (grader) WHERE NULLIF(g.grader_en,'') IS NULL",
    );
  if (labels.length) {
    const [table, column] =
      type === "grade" ? ["grades", "grade"] : ["graders", "shortName"];
    selects.push(`SELECT hg.hadithId FROM hadiths_grades hg JOIN ${table} d ON d.id=hg.${field}Id
      WHERE d.${column} IN (${labels.map(() => "?")})`);
    params.push(...labels);
  }
  const matches = await rows(
    `WITH changed AS (
    SELECT hadith_id,grader,grader_source_id FROM hdith_hadith_grades WHERE ${conditions.join(" OR ")}
  ) ${selects.join(" UNION ")}`,
    params,
  );
  return matches.map((row) => String(row.id));
}

export async function catalogGradeReports(
  type: string,
  body: Record<string, any>,
) {
  if (type === "legacy") {
    const old = /^\d+$/.test(body.id)
      ? await rows("SELECT shortName FROM graders WHERE id=?", [body.id])
      : [];
    return affectedGradeReports(
      "grader",
      [old[0]?.shortName, body.grader?.shortName].filter(Boolean),
    );
  }
  if (type !== "grade" && type !== "grader") return [];
  const normalize = hadithBilingualPairs.normalize;
  const keys = new Set(
    [
      body.originalKey,
      body.originalAr,
      body.valueAr,
      ...(Array.isArray(body.mergeKeys) ? body.mergeKeys : []),
    ]
      .filter(Boolean)
      .map(normalize),
  );
  if (!keys.size) return [];
  // Pair resolution also recognizes normalized spellings and historical catalog keys.
  const pairs = await rows(
    "SELECT pair_key,value_ar FROM hdith_bilingual_pairs WHERE pair_type=?",
    [type],
  );
  for (const pair of pairs) {
    if (keys.has(normalize(pair.value_ar)) || keys.has(pair.pair_key)) {
      keys.add(normalize(pair.value_ar));
      keys.add(pair.pair_key);
    }
  }
  const field = type === "grade" ? "grade" : "grader";
  const variants =
    await rows(`SELECT DISTINCT ${field} label FROM hdith_hadith_grades
    UNION SELECT ${type === "grade" ? "grade FROM grades" : "shortName FROM graders"}`);
  return affectedGradeReports(
    type,
    variants
      .map((row) => row.label)
      .filter((label) => keys.has(normalize(label))),
  );
}

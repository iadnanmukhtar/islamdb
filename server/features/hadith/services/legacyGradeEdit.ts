import createError from "http-errors";
import type { EditQueries } from "../../../editTransaction.js";

export async function editLegacyGrade(
  query: EditQueries, id: string | number, userId: string | number,
  field: "gradeId" | "graderId", value: unknown,
) {
  if (!/^(?:-1|\d+)$/.test(String(value)))
    throw createError(400, "Invalid legacy grade or grader");
  const catalog = field === "gradeId" ? "grades" : "graders";
  const [choice] = await query.rows(`SELECT id FROM ${catalog} WHERE id=? FOR SHARE`, [value]);
  if (!choice) throw createError(400, "Unknown legacy grade or grader");
  const [report] = await query.rows(
    "SELECT gradeId,graderId FROM hadiths WHERE id=? FOR UPDATE", [id],
  );
  if (!report) throw createError(404, "Hadith not found");
  report[field] = choice.id;
  // The reader uses the first legacy row. Preserve comments and additional opinions.
  const legacy = await query.rows(
    "SELECT id,gradeId,graderId FROM hadiths_grades WHERE hadithId=? ORDER BY id FOR UPDATE", [id],
  );
  const { gradeId, graderId } = report;
  if (legacy.slice(1).some(row => row.gradeId === gradeId && row.graderId === graderId))
    throw createError(409, "That grade and grader already exist in another legacy entry");
  if (legacy.length)
    await query.write("UPDATE hadiths_grades SET gradeId=?,graderId=? WHERE id=?", [gradeId, graderId, legacy[0].id]);
  else
    await query.write("INSERT INTO hadiths_grades (gradeId,graderId,hadithId) VALUES (?,?,?)", [gradeId, graderId, id]);
  await query.write(
    `UPDATE hadiths SET lastmod_user=?,lastfixed=CURRENT_TIMESTAMP(),${field}=? WHERE id=?`,
    [userId, choice.id, id],
  );
}

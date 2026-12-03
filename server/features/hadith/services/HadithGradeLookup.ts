
// Preserve the earliest translated row across BOTH matching rules, including
// database collation semantics. Independent equality predicates can use indexes;
// the old correlated OR forced a primary-index scan for every grade.
function translatedGraderSql(alias = 'hg') {
  if (!/^[a-z][a-z0-9_]*$/i.test(alias)) throw new TypeError('Invalid SQL alias');
  // Keep at most one candidate per rule. Avoid the primary-key walk MySQL
  // otherwise favors for ORDER BY id LIMIT 1 when no translation exists.
  const candidate = (column: 'grader_source_id' | 'grader') => `(SELECT /*+ NO_INDEX(shared_grade PRIMARY) */ shared_grade.id, shared_grade.grader_en
    FROM hdith_hadith_grades shared_grade
    WHERE shared_grade.${column}=${alias}.${column}
      AND NULLIF(shared_grade.grader_en, '') IS NOT NULL
    ORDER BY shared_grade.${column}, shared_grade.id LIMIT 1)`;
  return `COALESCE(NULLIF(${alias}.grader_en, ''),
    (SELECT candidates.grader_en FROM (
      ${candidate('grader_source_id')} UNION ALL ${candidate('grader')}
    ) candidates ORDER BY candidates.id LIMIT 1),
    (SELECT gr.shortName_en FROM graders gr WHERE gr.shortName=${alias}.grader LIMIT 1))`;
}

const indexes = [
  { name: 'hdith_grade_source_lookup', columns: ['grader_source_id', 'id'] },
  { name: 'hdith_grade_name_lookup', columns: ['grader', 'id'] }
];
export default { translatedGraderSql, indexes };

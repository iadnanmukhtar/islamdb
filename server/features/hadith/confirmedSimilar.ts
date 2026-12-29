// The reader already has the source's part. The picker knows only its ID.
export function confirmedSimilar(id: number | string, source?: { part?: string }) {
  const part = source?.part;
  const knownPart = part && String(part).trim().toLowerCase() !== "null" ? part : null;
  const partSql = source ? "?" :
    "(SELECT part FROM hadiths WHERE id=? AND part<>'' AND LOWER(TRIM(part))<>'null')";
  return {
    sql: `SELECT hadithId2 id,1 rating,0 candidate FROM hadiths_sim WHERE hadithId1=?
      UNION SELECT hadithId1,1,0 FROM hadiths_sim WHERE hadithId2=?
      UNION SELECT h.id,1,0 FROM hadiths h WHERE h.part=${partSql}
        AND NOT EXISTS (SELECT 1 FROM hadiths_sim_suppressed s
          WHERE (s.hadithId1=? AND s.hadithId2=h.id) OR (s.hadithId2=? AND s.hadithId1=h.id))`,
    args: [id, id, source ? knownPart : id, id, id],
  };
}

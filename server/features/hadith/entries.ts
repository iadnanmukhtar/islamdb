// Keep the indexed single-table paths for unmixed books. Restrict both arms
// before materialization, including when the outer query paginates by heading.
export const mixedFlag = "IF(b.virtual=0 AND EXISTS(SELECT 1 FROM hadiths_virtual link WHERE link.bookId=b.id),1,NULL) AS mixed";
type Owner = Record<string, any>;
export function entryTable(owner: Owner) {
  if (owner.virtual) return "hadiths_virtual";
  if (!owner.mixed) return "hadiths";
  const id = Number(owner.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw Error("Invalid mixed book");
  const columns = "id,bookId,tocId,h1,h2,h3,num,num0,numInChapter,ordinal";
  return `(SELECT ${columns},id hadithId,NULL virtualId,NULL ref_num FROM hadiths WHERE bookId=${id}
    UNION ALL SELECT ${columns},hadithId,id virtualId,ref_num FROM hadiths_virtual WHERE bookId=${id} AND hadithId IS NOT NULL)`;
}

export function placementFields(owner: Owner, alias: string) {
  const id = alias + (owner.mixed ? ".virtualId" : ".id");
  const notes = owner.mixed
    ? ["note","note_en"].map(field => `IF(${id} IS NULL,editorial.${field},placement.${field}) ${field}`).join(",")
    : `${alias}.note,${alias}.note_en`;
  return `${alias}.num displayNumber,${id} virtualId,${alias}.ref_num virtualReference,${notes}`;
}

export function placementJoin(owner: Owner, alias: string) {
  return owner.mixed ? `LEFT JOIN hadiths_virtual placement ON placement.id=${alias}.virtualId
    LEFT JOIN hadith_editorial_notes editorial ON editorial.hadith_id=h.id` : "";
}

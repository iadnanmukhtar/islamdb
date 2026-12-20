const variant = "([a-zA-Z]+|-[0-9]+)";
export const reportSuffix = variant + "$";
export const virtualNumberPattern = new RegExp("^([0-9]+)" + variant + "?$");

// Match findReport: a linked number or its suffixed fallback takes precedence
// over unlinked text. Never advertise a fallback as a second copy of the URL.
export function canonicalVirtualReport(alias: string) {
  return `${alias}.id=(
    SELECT candidate.id FROM hadiths_virtual candidate
    WHERE candidate.bookId=${alias}.bookId AND candidate.num=${alias}.num
      AND (candidate.hadithId IS NOT NULL OR (
        NULLIF(candidate.textActual,'') IS NOT NULL AND
        (candidate.num NOT REGEXP '^[0-9]+$' OR NOT EXISTS (
          SELECT 1 FROM hadiths_virtual part WHERE part.bookId=candidate.bookId AND part.hadithId IS NOT NULL
            AND part.num LIKE CONCAT(candidate.num,'%') AND part.num REGEXP CONCAT('^',candidate.num,'${reportSuffix}')
        ))))
    ORDER BY candidate.hadithId IS NULL,candidate.ordinal,candidate.id LIMIT 1)`;
}

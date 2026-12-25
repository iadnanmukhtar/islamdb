export const scholarlyHeading = "من أقوال أهل العلم";
export const benefitHeading = "فائدة";
export const linguisticHeading = "في اللغة";
export const quranHeading = "في القرآن الكريم";

export type MaaniMeaning = {
  phrase: string;
  meaning: string;
  references: string[];
};
type Quotation = { ordinal?: number; text: string; attribution?: string; phrase?: string };
type Source = {
  commentary?: string[];
  scholars?: Quotation[];
  maani?: MaaniMeaning[];
  contexts?: string[];
  forms?: {
    commentary: string[];
    linguistic: string[];
    quranic: string[];
    benefit: string[];
    scholars: Quotation[];
    context: Quotation[];
  }[];
};

export function dictionaryCommentary(row: Source) {
  // A resolved word already has split, deduplicated and corrected sections.
  const primary = row.forms?.[0];
  if (primary) return {
    commentary: primary.commentary, linguistic: primary.linguistic, quranic: primary.quranic,
    benefits: primary.benefit, scholars: primary.scholars, contexts: primary.context,
  };
  const commentary: string[] = [],
    linguistic: string[] = [],
    quranic: string[] = [],
    benefits: string[] = [],
    fallback: Quotation[] = [];
  for (const block of row.commentary || []) {
    const text = block.trim();
    const heading = [
      scholarlyHeading,
      benefitHeading,
      linguisticHeading,
      quranHeading,
    ].find((h) => text.startsWith(h));
    if (!heading) {
      if (text) commentary.push(text);
      continue;
    }
    const body = text.slice(heading.length).replace(/^[\s—:]+/, "");
    if (!body) continue;
    if (heading === benefitHeading) benefits.push(body);
    else if (heading === linguisticHeading) linguistic.push(body);
    else if (heading === quranHeading) quranic.push(body);
    else fallback.push({ text: body });
  }
  const contexts = (row.contexts || []).map(contextMeaning);
  for (const { phrase, meaning, references } of row.maani || []) {
    contexts.push({
      phrase,
      text: meaning,
      attribution: references?.join("، "),
    });
  }
  const quotes = row.scholars?.filter((q) => q.text.trim());
  return {
    contexts,
    linguistic,
    quranic,
    commentary,
    benefits,
    scholars: quotes?.length ? quotes : fallback,
  };
}

// Preserve parentheses in the definition. Only a final ayah citation and
// its optional occurrence count are styled as a reference.
export function contextMeaning(value: string): Quotation {
  const citation =
    /\s+(\([^()]+:\s*[\d٠-٩]+\)(?:\s+في [\d٠-٩]+ مواضع)?)$/u.exec(value);
  return citation && citation.index > 0
    ? { text: value.slice(0, citation.index), attribution: citation[1] }
    : { text: value };
}

export const latinReferenceDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - "٠".charCodeAt(0)));

// Keep Arabic display labels and ASCII route segments independent of bidi layout.
export function dictionaryTextParts(value: string) {
  const parts: { text: string; ref?: string }[] = [];
  let start = 0;
  for (const m of value.matchAll(
    /(آل عمران|[ء-ي]+) ([٠-٩]{1,3}:[٠-٩]{1,3})/gu,
  )) {
    if (m.index > start) parts.push({ text: value.slice(start, m.index) });
    parts.push({
      text: m[0],
      ref: latinReferenceDigits(m[2]),
    });
    start = m.index + m[0].length;
  }
  if (start < value.length) parts.push({ text: value.slice(start) });
  return parts;
}

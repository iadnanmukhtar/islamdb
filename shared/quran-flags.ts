export const flagBatchSize = 1000;

// A word is identified by its position within an ayah, never by its spelling.
export function isFlagReference(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{0,2}:[1-9]\d{0,2}(?::[1-9]\d{0,2})?$/.test(value)) return false;
  const [surah, ayah, word] = value.split(":").map(Number);
  return surah <= 114 && ayah <= 286 && (!word || word <= 200);
}

export function flagReferences(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isFlagReference))] : [];
}

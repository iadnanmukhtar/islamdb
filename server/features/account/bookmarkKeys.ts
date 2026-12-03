export function normalizeIdArray(ids: unknown, max = 500) {
  if (!Array.isArray(ids)) return [];
  return Array.from(new Set(ids
    .map(id => parseInt(id, 10))
    .filter(id => Number.isInteger(id) && id > 0)))
    .slice(0, max);
}

export function normalizeAliasArray(aliases: unknown, max = 200) {
  if (!Array.isArray(aliases)) return [];
  return Array.from(new Set(aliases
    .map(alias => String(alias || '').trim())
    .filter(alias => /^[A-Za-z0-9_-]+$/.test(alias))))
    .slice(0, max);
}

export function normalizeTafsirBookmarkArray(refs: unknown, max = 200) {
  if (!Array.isArray(refs)) return [];
  return Array.from(new Set(refs
    .map(ref => String(ref || '').trim())
    .filter(ref => /^[A-Za-z0-9_-]+:[0-9]{1,3}:[0-9]{1,3}$/.test(ref))))
    .slice(0, max);
}


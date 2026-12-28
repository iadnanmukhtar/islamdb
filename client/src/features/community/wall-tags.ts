export function normalizeWallTag(value: string) {
  return value.trim().replace(/^#+/, "").trim().toLowerCase();
}

export function wallTags(tags: string | undefined) {
  return [...new Set(String(tags || "").split(",").map(normalizeWallTag).filter(Boolean))];
}

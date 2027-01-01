// A decimal zero suffix can occur in old book links. Never interpret a
// fractional native heading such as 11.1 as two canonical levels.
export function canonicalCode(numbers: string[]) {
  if (!numbers.length || numbers.length > 4 ||
      numbers.some(n => !/^\d+(?:\.0+)?$/.test(n) || !Number.isSafeInteger(+n) || +n < 1))
    return undefined;
  return numbers.map(Number).join(".");
}

// Bare four-number addresses already identify canonical topics.
export function nativeHeadingPath(alias: string, coordinates: string[]) {
  return "/" + alias + (coordinates.length === 4 ? "/original/" : "/") + coordinates.join("/");
}

// Bare one-to-three-part addresses belong to native books, except in the Index.
export function canonicalHeadingPath(path: string) {
  const [prefix, alias, ...parts] = path.split("/");
  if (prefix || !alias || !/^[a-z][\w-]*$/.test(alias) || alias === "quran" || alias === "sharh") return false;
  if (parts[0] === "canonical")
    return (parts.length === 2 && /^[a-z][\w-]*$/.test(parts[1])) || !!canonicalCode(parts.slice(1));
  return (alias === "index" || parts.length === 4) && !!canonicalCode(parts);
}

export function canonicalTocResource(path: string) {
  const name = path.split("?", 1)[0].replace(/\/$/, "");
  return name === "/hadith-toc" || name === "/pages/index" ||
    /^\/books\/[\w-]+\/canonical-toc(?:\/|$)/.test(name) ||
    /^\/reader\/hadith\/index\/outline(?:\/|$)/.test(name) ||
    name.startsWith("/pages/") && canonicalHeadingPath(name.slice("/pages".length));
}

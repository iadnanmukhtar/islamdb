// An edition's script is part of its destination. Carry other reader options through.
export function bookRedirectHref(target: string, incoming: URLSearchParams, hash = "") {
  const url = new URL(target, "http://localhost");
  const fixed = new Set(url.searchParams.keys());
  for (const [key, value] of incoming) if (!fixed.has(key)) url.searchParams.append(key, value);
  return url.pathname + url.search + (url.hash || hash);
}

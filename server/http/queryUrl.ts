// Only relative request targets cross the reader/API boundary. Keep navigation
// selectors useful while keeping private search text and credentials out of logs.
export const readerUrlHeader = "x-islamdb-reader-url";

export function queryLogUrl(target: string | undefined) {
  if (!target || !/^\/(?![/\\])/.test(target)) return undefined;
  const url = URL.parse(target, "http://localhost");
  if (!url) return undefined;
  const pathname = url.pathname.replace(
    /(\/(?:notebook\/shared|community\/(?:email-)?unsubscribe)\/)[^/]+/gi, "$1[redacted]",
  );
  const params = new URLSearchParams();
  for (const [name, value] of url.searchParams) {
    const publicSelector = /^(?:page|offset|limit|b|book|area|sort|lang|review|memorize|help|mode|surah|ayah)$/i.test(name);
    params.append(name, !value || publicSelector && /^[\w:.,-]{1,120}$/.test(value) ? value : "[redacted]");
  }
  return (pathname + (params.size ? "?" + params : "")).slice(0, 2048);
}

const apiPrefix = "/api/v1";

export function readerApiPath(path: string) {
  return apiPrefix + path;
}

// HTML advertises real API URLs. Cached data and earlier documents use loader keys.
export function readerApiKey(path: string) {
  return path.startsWith(apiPrefix + "/") ? path.slice(apiPrefix.length) : path;
}

export function communityMediaUrl(value?: string) {
  return value?.replace(/^\/(?:api\/v1\/)?community\/(media|profile-photo)\//,
    (_, kind) => readerApiPath("/community/" + kind + "/"));
}

// Only resolve display fields in anonymous HTML. Editor Markdown and upload
// responses must keep their original storage paths.
function publishedMedia(key: string, value: unknown) {
  if (typeof value !== "string") return value;
  if (key === "coverUrl" || key === "cover" || key === "photo" || key === "avatarFallback")
    return communityMediaUrl(value);
  if (key === "mediaHtml" || key === "html")
    return value.replace(/(<img\b[^>]*?\ssrc=["'])(\/community\/[^"']+)(["'])/gi,
      (_, attr, path, quote) => attr + communityMediaUrl(path) + quote);
  return value;
}

export async function publicReaderJson(response: Response, path: string) {
  if (/^\/(?:library\/articles|blog\/archive\/cards|community\/(?:feed|authors|contributors|blog-feed-state)|pages\/(?:community|blog))(?:[/?]|$)/.test(path))
    return JSON.parse(await response.text(), publishedMedia);
  const data = await response.json();
  // Solid embeds these deferred lookups in the public document.
  if (data?.similarPath?.startsWith("/reader/hadith/")) data.similarPath = readerApiPath(data.similarPath);
  if (data?.outlineBase?.startsWith("/books/")) data.outlineBase = readerApiPath(data.outlineBase);
  return data;
}

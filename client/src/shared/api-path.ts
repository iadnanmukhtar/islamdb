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

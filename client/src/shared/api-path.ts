export function readerApiPath(path: string) {
  return "/api/v1" + path;
}

export function communityMediaUrl(value?: string) {
  return value?.replace(/^\/(?:api\/v1\/)?community\/(media|profile-photo)\//,
    (_, kind) => readerApiPath("/community/" + kind + "/"));
}

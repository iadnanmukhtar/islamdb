// A navigation proof for Community documents. It is never an API bearer token.
export const communityAccessCookie = "islamdb_community_access";

export function isMultiTagCommunityWall(url: URL) {
  return /^\/community\/?$/.test(url.pathname) && url.searchParams.getAll("tag").length > 1;
}

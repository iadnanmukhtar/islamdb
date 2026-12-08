// A navigation proof for Community documents. It is never an API bearer token.
export const communityAccessCookie = "islamdb_community_access";

export function isFilteredCommunityWall(url: URL) {
  if (!/^\/community\/?$/.test(url.pathname)) return false;
  for (const [name, value] of url.searchParams) {
    if (!value) continue;
    if (name === "tag" || name === "category") return true;
    if ((name === "filter" || name === "kind") && value !== "all") return true;
  }
  return false;
}

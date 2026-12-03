export async function postChanged(id: number | string) {
  const { publicationsChanged } = await import("../seo/publications.js");
  publicationsChanged();
  const { syncPost } = await import("./communityIndex.js");
  return syncPost(id);
}

export async function authorChanged(uid: string) {
  const { publicationsChanged } = await import("../seo/publications.js");
  publicationsChanged();
  const { syncAuthor } = await import("./communityIndex.js");
  return syncAuthor(uid);
}

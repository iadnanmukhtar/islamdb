export type CoverBook = {
  alias?: string;
  type?: string;
  name?: string;
  authorShortName?: string;
  content_lastmod?: string | Date;
};

export function bookCoverPath(book?: CoverBook) {
  if (!book?.alias) return;
  // Include the displayed fields even when an import leaves the revision unchanged.
  const key = JSON.stringify([book.type, book.name, book.authorShortName, book.content_lastmod]);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return "/api/v1/books/" + encodeURIComponent(book.alias) + "/cover.png?v=" + (hash >>> 0).toString(36);
}

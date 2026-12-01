// Publish the displayed work so opening search doesn't depend on the filter catalog.
export function searchBookContext(book: { alias?: string; shortName_en?: string; name_en?: string }, field: "b" | "tafsir") {
  return {
    "data-search-book": book.alias,
    "data-search-book-label": book.shortName_en || book.name_en || book.alias,
    "data-search-book-field": field,
  };
}

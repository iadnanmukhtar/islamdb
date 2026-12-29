import sanitize from "sanitize-html";

export function suggestionHtml(fragment: string) {
  return sanitize(fragment, {
    allowedTags: ["mark", "i", "b", "em", "strong"],
    allowedAttributes: {},
  });
}

import contentMarkdown from "../notebook/services/ContentMarkdown.js";

type SourceRow = Record<string, any>;

// Retain Markdown for editing and sharing. Render definitions with their passage
// so repeated references and return links belong to the same document.
export function renderPassageFields(row: SourceRow, fields: string[]) {
  const rendered: Record<string, string> = {};
  for (const name of fields) {
    for (const suffix of ["", "_en"]) {
      const field = name + suffix;
      let source = row[field];
      if (typeof source !== "string" || !source.trim()) continue;
      const note = row["footnote" + suffix];
      const definitions = /^ {0,3}\[\^[^\]]+\]:/m.test(note || "");
      if (name === "body" && definitions)
        source += "\n\n" + note;
      if (name === "footnote" && row["body" + suffix] && definitions) continue;
      rendered[field] = contentMarkdown.renderPublic(source, "passage");
    }
  }
  if (Object.keys(rendered).length) row.rendered = rendered;
}

export function renderHadith(row: SourceRow) {
  renderPassageFields(row, ["body", "footnote", "note", "chain"]);
}

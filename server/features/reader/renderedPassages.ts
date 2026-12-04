import contentMarkdown from "../notebook/services/ContentMarkdown.js";

type SourceRow = Record<string, any>;

// Retain Markdown for editing and sharing. Render definitions with their passage
// so repeated references and return links belong to the same document.
export function renderPassageFields(row: SourceRow, fields: string[]) {
  const rendered: Record<string, string> = {};
  for (const suffix of ["", "_en"]) {
    const note = row["footnote" + suffix];
    const linkedNote = Boolean(row["body" + suffix]?.trim()) && /^ {0,3}\[\^[^\]]+\]:/m.test(note || "");
    for (const name of fields) {
      const field = name + suffix;
      let source = row[field];
      if (typeof source !== "string" || !source.trim()) continue;
      if (name === "body" && linkedNote)
        source += "\n\n" + note;
      if (name === "footnote" && linkedNote) continue;
      rendered[field] = contentMarkdown.renderPublic(source, "passage");
    }
  }
  if (Object.keys(rendered).length) row.rendered = rendered;
}

export function renderHadith(row: SourceRow) {
  renderPassageFields(row, ["body", "footnote", "note", "chain"]);
}

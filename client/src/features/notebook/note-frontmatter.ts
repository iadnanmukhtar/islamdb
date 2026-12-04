// Separate editable YAML without changing the authored line endings or source offsets.
export function splitNoteFrontmatter(markdown: string) {
  const match = markdown.startsWith("---") && /^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m.exec(markdown);
  const header = match && match.index === 0 ? match : null;
  return {
    header: header?.[0] || "",
    fields: header?.[1].replace(/\r?\n$/, "") || "",
    body: header ? markdown.slice(header[0].length) : markdown,
  };
}

export const notebookThemes = ["note", "paper", "calm", "focus", "sage", "quiet"];
export const defaultNotebookTheme = "focus";

export function normalizeNotebookTheme(value?: unknown) {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return notebookThemes.includes(key) ? key : defaultNotebookTheme;
}

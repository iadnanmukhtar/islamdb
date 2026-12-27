import { normalizeNotebookTheme } from "../../../../shared/notebook-theme.js";

export function notebookPreferences(value?: Record<string, unknown> | null) {
  const size = value?.textSize;
  return {
    theme: normalizeNotebookTheme(value?.theme),
    textSize: typeof size === "number" && size >= 75 && size <= 200 && size % 5 === 0 ? size : 100,
    lineNumbers: value?.lineNumbers !== false,
    reopenLast: value?.reopenLast !== false,
  };
}

export type NotebookPreferences = ReturnType<typeof notebookPreferences>;

import { normalizeDigits } from "./slash-arabic";
import { digits } from "../../../../shared/verse-script";

export const tableExample = [
  "/table 3x4 for 3 columns and 4 rows",
  "/جدول ٣×٤",
];
export type TableSize = { columns: number; rows: number };
export const defaultTable: TableSize = { columns: 3, rows: 3 };
export function tableSize(query: string) {
  if (!query) return defaultTable;
  const match = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(normalizeDigits(query));
  if (!match) return;
  const columns = Number(match[1]),
    rows = Number(match[2]);
  if (columns >= 1 && columns <= 50 && rows >= 1 && rows <= 100)
    return { columns, rows };
}

export function slashBlock(id: string, arabic: boolean, size?: TableSize) {
  const tr = (en: string, ar: string) => (arabic ? ar : en);
  const block = (text: string, field = "") => ({ text, field, inline: false });
  const inline = (text: string, field = "") => ({ text, field, inline: true });
  const title = tr("Title", "العنوان"),
    body = tr("Text", "النص");
  switch (id) {
    case "table": {
      if (!size) return;
      const row = (cell: (i: number) => string) =>
        "| " +
        Array.from({ length: size.columns }, (_, i) => cell(i + 1)).join(
          " | ",
        ) +
        " |";
      const heading = (i: number) => tr("Column " + i, "عمود " + digits(i));
      const lines = [
        row(heading),
        row(() => "---"),
        ...Array(size.rows - 1).fill(row(() => " ")),
      ];
      return block(lines.join("\n"), heading(1));
    }
    case "todo": {
      const task = tr("Task", "المهمة");
      return block("- [ ] " + task, task);
    }
    case "toggle":
      return block(
        "<details><summary>" + title + "</summary>" + body + "</details>",
        title,
      );
    case "toc":
      return block("@[toc]");
    case "callout":
    case "tip":
    case "warning": {
      const type = id === "callout" ? "NOTE" : id.toUpperCase();
      return block("> [!" + type + "] " + title + "\n> " + body, title);
    }
    case "code":
      return block("~~~\n" + body + "\n~~~", body);
    case "definition": {
      const term = tr("Term", "المصطلح");
      return block(term + "\n: " + tr("Definition", "التعريف"), term);
    }
    case "diagram": {
      const start = tr("Start", "البداية");
      return block(
        "~~~mermaid\nflowchart " +
          tr("LR", "RL") +
          "\n  A[" +
          start +
          "] --> B[" +
          tr("End", "النهاية") +
          "]\n~~~",
        start,
      );
    }
    case "private":
      return block("%%\n" + body + "\n%%", body);
    case "date":
      return inline(
        new Intl.DateTimeFormat(tr("en-US", "ar"), {
          dateStyle: "medium",
          calendar: "gregory",
        }).format(new Date()),
      );
    case "time":
      return inline(
        new Intl.DateTimeFormat(tr("en-US", "ar"), {
          timeStyle: "short",
        }).format(new Date()),
      );
  }
}

import { For } from "solid-js";
import { digits } from "../../../../shared/verse-script";

import type { TableSize } from "./slash-blocks";
const width = 8,
  height = 6;
const cells = Array.from({ length: width * height }, (_, i) => ({
  columns: (i % width) + 1,
  rows: Math.floor(i / width) + 1,
}));
export function resizeTable(size: TableSize, key: string, rtl: boolean) {
  const dx =
    (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0) * (rtl ? -1 : 1);
  const dy = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  return {
    columns: Math.max(1, Math.min(width, size.columns + dx)),
    rows: Math.max(1, Math.min(height, size.rows + dy)),
  };
}
export function SlashTable(p: {
  size: TableSize;
  arabic: boolean;
  change: (size: TableSize) => void;
  insert: (size: TableSize) => void;
}) {
  const label = ({ columns, rows }: TableSize) =>
    p.arabic
      ? "الأعمدة " + digits(columns) + " × الصفوف " + digits(rows)
      : columns +
        " column" +
        (columns === 1 ? "" : "s") +
        " × " +
        rows +
        " row" +
        (rows === 1 ? "" : "s");
  return (
    <div class="slash-table">
      <header>
        <strong>{p.arabic ? "إدراج جدول" : "Insert table"}</strong>
        <output aria-live="polite">{label(p.size)}</output>
      </header>
      <div
        class="slash-cells"
        style={{ "grid-template-columns": "repeat(" + width + ",1fr)" }}
      >
        <For each={cells}>
          {(cell) => (
            <button
              type="button"
              tabindex="-1"
              aria-label={label(cell)}
              classList={{
                selected:
                  cell.columns <= p.size.columns && cell.rows <= p.size.rows,
              }}
              onPointerMove={(event) => {
                if (event.pointerType === "mouse") p.change(cell);
              }}
              onClick={() => p.insert(cell)}
            />
          )}
        </For>
      </div>
      <div>{p.arabic ? "يشمل صف العناوين" : "Includes a header row"}</div>
    </div>
  );
}

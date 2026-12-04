import { EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";

// CodeMirror sizes each gutter cell to the whole source line, including wraps.
// Center the digits on the first rendered text run, or on the empty line itself.
export const lineNumberAlignment = ViewPlugin.fromClass(class {
  private readonly resized = new ResizeObserver(() => this.measure());
  private observed = new Set<Element>();

  destroy() { this.resized.disconnect(); }

  constructor(readonly view: EditorView) {
    this.measure();
  }

  update(update: ViewUpdate) {
    if (update.viewportChanged || update.geometryChanged || update.docChanged || update.selectionSet || update.focusChanged)
      this.measure();
  }

  measure() {
    const view = this.view;
    const plugin = this;
    view.requestMeasure({
      key: this,
      read() {
        const rows = new Map<number, Element>();
        for (const row of view.contentDOM.children) {
          if (row.matches(".cm-line, .notebook-live-token"))
            rows.set(view.state.doc.lineAt(view.posAtDOM(row)).number, row);
        }
        const subrows = new Map<number, Element>();
        for (const [first, widget] of rows) {
          if (widget.classList.contains("notebook-numbered-widget"))
            widget.querySelectorAll<HTMLElement>("[data-note-row]").forEach(row =>
              subrows.set(first + Number(row.dataset.noteRow), row));
        }
        const mounted = new Set(subrows.values());
        for (const row of plugin.observed) if (!mounted.has(row)) plugin.resized.unobserve(row);
        for (const row of mounted) if (!plugin.observed.has(row)) plugin.resized.observe(row);
        plugin.observed = mounted;
        const rowOffsets = new Map<HTMLElement, number>();
        for (const group of view.dom.querySelectorAll(".notebook-row-numbers")) {
          const top = group.getBoundingClientRect().top;
          for (const label of group.querySelectorAll<HTMLElement>("[data-note-line]")) {
            const row = subrows.get(Number(label.dataset.noteLine));
            if (row) rowOffsets.set(label, row.getBoundingClientRect().top - top);
          }
        }
        const range = document.createRange();
        const offsets = new Map<HTMLElement, number>();
        for (const cell of view.dom.querySelectorAll<HTMLElement>(".cm-lineNumbers .cm-gutterElement")) {
          if (cell.style.visibility === "hidden") continue;
          const digits = cell.firstChild;
          const row = rows.get(parseInt(cell.textContent || "", 10));
          if (!row || digits?.nodeType !== Node.TEXT_NODE) {
            offsets.set(cell, 0);
            continue;
          }
          const bounds = row.getBoundingClientRect();
          let center = bounds.height / 2;
          const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent?.length) continue;
            range.setStart(node, 0);
            range.setEnd(node, 1);
            const first = range.getClientRects()[0];
            if (first?.height) {
              center = first.top - bounds.top + first.height / 2;
              break;
            }
          }
          range.selectNodeContents(digits);
          const label = range.getBoundingClientRect();
          const current = parseFloat(cell.style.paddingTop) || 0;
          offsets.set(cell, Math.max(0, Math.round(current + center -
            (label.top - cell.getBoundingClientRect().top + label.height / 2))));
        }
        return {offsets, rowOffsets};
      },
      write({offsets, rowOffsets}) {
        for (const [label, offset] of rowOffsets) {
          const top = offset + "px";
          if (label.style.top !== top) label.style.top = top;
        }
        for (const [cell, offset] of offsets) {
          const padding = offset ? offset + "px" : "";
          if (cell.style.paddingTop !== padding) cell.style.paddingTop = padding;
        }
      },
    });
  }
});

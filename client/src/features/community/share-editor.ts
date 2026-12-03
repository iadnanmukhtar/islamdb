// Adapted from HadithDB's Community short editor. Each dialog owns its listeners.
import { parallelText, shortcuts } from "./share-formatting.js";
import { caretRect } from "../notebook/note-wiki.js";
import { caretOffset } from "./editor-caret.js";
export { caretOffset } from "./editor-caret.js";
import {
  render,
  serialize,
  reconcileFootnotes,
  styleContent,
  plainMarkdownLine,
  safeLink,
  escape,
} from "./editor-markdown.js";
type Caret = { path: number[]; offset: number };
interface Editor {
  dispose(): void;
  hydrate(): void;
  format(command: string, arg?: string): void;
  restoreSourceSelection(start: number, end: number): void;
  readonly mode: string;
}
const instances = new WeakMap<HTMLTextAreaElement, Editor>();
export function install(source: HTMLTextAreaElement, modeSlot?: HTMLElement) {
  const listeners = new AbortController();
  const signal = listeners.signal;
  const observers: ResizeObserver[] = [];
  function observe(observer: ResizeObserver, target: Element) {
    observer.observe(target);
    observers.push(observer);
  }
  const installed = instances.get(source);
  if (installed) return installed;
  source.dataset.propheticSpeech = "";
  const isArticle = source.dataset.articleEditor !== undefined;
  const renderContent = (text: string) =>
    render(text, source.dataset.propheticSpeech !== undefined);
  function toFormatted() {
    mode = "rich";
    hydrate();
  }
  const shell = document.createElement("div");
  shell.className =
    "community-short-editor" +
    (source.dataset.articleEditor !== undefined
      ? " community-article-surface"
      : "");
  const tools = document.createElement("div");
  tools.className = "community-short-tools";
  tools.lang = "en";
  tools.dir = "ltr";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "community-editor-mode community-editor-mode-toggle";
  const modeIcon = document.createElement("i");
  modeIcon.setAttribute("aria-hidden", "true");
  toggle.append(modeIcon);
  const rich = document.createElement("div");
  rich.className =
    "community-rich-input notebook-markdown" +
    (isArticle ? " community-reading-body prose" : "");
  rich.contentEditable = "true";
  rich.setAttribute("role", "textbox");
  rich.setAttribute("aria-multiline", "true");
  rich.setAttribute(
    "aria-label",
    source.getAttribute("aria-label") ||
      source.labels?.[0]?.textContent ||
      source.placeholder ||
      "Post text",
  );
  rich.dataset.placeholder = source.placeholder;
  rich.dir = "auto";
  if (source.dataset.propheticSpeech !== undefined)
    rich.dataset.propheticSpeech = "";
  const hint = document.createElement("span");
  hint.className = "community-editor-hint";
  hint.textContent = isArticle
    ? "Use the formatting bar above"
    : "Type Markdown or select text to format";
  const removeColumns = document.createElement("button");
  removeColumns.type = "button";
  removeColumns.className = "community-remove-columns community-editor-mode";
  removeColumns.innerHTML = '<i class="bi bi-x-lg" aria-hidden="true"></i>';
  removeColumns.title = "Remove column layout";
  removeColumns.setAttribute("aria-label", "Remove column layout");
  removeColumns.hidden = true;
  const undoColumns = document.createElement("button");
  undoColumns.type = "button";
  undoColumns.className = "community-remove-columns community-editor-mode";
  undoColumns.textContent = "Undo column layout change";
  undoColumns.hidden = true;
  let activeRow: HTMLElement | null | undefined = null,
    removedColumns: {
      row: HTMLElement;
      marker: Comment;
      lines: HTMLElement[];
      after?: string;
    } | null = null;
  let formatHistory: {
      before: string;
      after: string;
      beforePoint: Caret | null;
      afterPoint: Caret | null;
      beforeMarkdown: string;
      afterMarkdown: string;
    }[] = [],
    formatHistoryIndex = 0;
  tools.append(hint, toggle);
  shell.append(tools, removeColumns, undoColumns, rich);
  source.before(shell);
  shell.insertBefore(source, rich);
  const footerMode =
    modeSlot ||
    (isArticle && source.form?.querySelector("[data-article-editor-mode]"));
  if (footerMode) {
    footerMode.append(toggle);
    tools.hidden = true;
  }
  let mode = "rich",
    syncing = false,
    savedRange: Range | null = null,
    composing = false,
    lastHTML = "",
    lastMarkdown = "";
  const required = source.required;
  source.required = false;
  function sync() {
    if (mode !== "rich" || syncing || rich.innerHTML === lastHTML) return;
    rich.querySelectorAll("[data-markdown-boundary]").forEach((boundary) => {
      if (boundary.textContent === "\u200b") return;
      const first = boundary.firstChild;
      if (first instanceof Text && first.data.startsWith("\u200b"))
        first.deleteData(0, 1);
      boundary.removeAttribute("data-markdown-boundary");
    });
    rich.querySelectorAll("[data-markdown-spacer]").forEach((el) => {
      if (el.textContent.trim()) {
        el.removeAttribute("data-markdown-spacer");
        el.classList.remove("markdown-spacer");
      }
    });
    styleContent(rich, true);
    reconcileFootnotes(rich);
    const markdown = serialize(rich);
    if (markdown === lastMarkdown) {
      lastHTML = rich.innerHTML;
      return;
    }
    lastMarkdown = markdown;
    lastHTML = rich.innerHTML;
    syncing = true;
    source.value = markdown;
    source.dispatchEvent(new Event("input", { bubbles: true }));
    syncing = false;
    rich.setAttribute(
      "aria-invalid",
      String(source.maxLength > 0 && markdown.length > source.maxLength),
    );
  }
  function sizeSource() {
    if (mode !== "source" || source.hidden) return;
    if (isArticle) {
      // Measuring the live textarea at zero height collapses the page and
      // clamps its scroll position before the full article height is restored.
      const measure = document.createElement("textarea"),
        style = getComputedStyle(source);
      for (const property of Array.from(style))
        measure.style.setProperty(property, style.getPropertyValue(property));
      Object.assign(measure.style, {
        position: "fixed",
        top: "0",
        left: "0",
        visibility: "hidden",
        pointerEvents: "none",
        height: "0",
        minHeight: "0",
        maxHeight: "none",
        overflow: "hidden",
      });
      measure.tabIndex = -1;
      measure.setAttribute("aria-hidden", "true");
      measure.value = source.value;
      document.body.append(measure);
      const border =
        style.boxSizing === "border-box"
          ? (parseFloat(style.borderTopWidth) || 0) +
            (parseFloat(style.borderBottomWidth) || 0)
          : -(parseFloat(style.paddingTop) || 0) -
            (parseFloat(style.paddingBottom) || 0);
      const height = measure.scrollHeight + border;
      measure.remove();
      source.style.height = height + "px";
      return;
    }
    source.style.height = "0px";
    source.style.height = source.scrollHeight + "px";
  }
  function hydrate() {
    if (syncing) return;
    removedColumns = null;
    formatHistory = [];
    formatHistoryIndex = 0;
    undoColumns.hidden = true;
    removeColumns.hidden = true;
    activeRow = null;
    const rendered = renderContent(source.value);
    if (mode === "rich" && !rendered) mode = "source";
    if (rendered && mode === "rich") {
      rich.replaceChildren(...rendered.childNodes);
      lastHTML = rich.innerHTML;
      lastMarkdown = serialize(rich);
    }
    source.hidden = mode === "rich";
    rich.hidden = mode !== "rich";
    const editingLayout = rich.closest<HTMLElement>(
      ".community-editing-layout",
    );
    if (editingLayout) editingLayout.hidden = rich.hidden;
    source.required = mode === "source" && required;
    modeIcon.className = mode === "rich" ? "bi bi-markdown" : "bi bi-card-text";
    toggle.title =
      mode === "rich"
        ? "Switch to Markdown editing"
        : "Switch to formatted editing";
    toggle.setAttribute("aria-label", toggle.title);
    hint.textContent =
      mode === "rich"
        ? isArticle
          ? "Use the formatting bar above"
          : "Type Markdown or select text to format"
        : rendered
          ? "Markdown editing"
          : "Advanced formatting · Markdown editing";
    rich.contentEditable = String(!source.disabled && !source.readOnly);
    rich.setAttribute("aria-disabled", String(source.disabled));
    toggle.disabled = source.disabled || (mode === "source" && !rendered);
    if (mode !== "rich") {
      removeColumns.hidden = true;
      activeRow = null;
      sizeSource();
    }
  }
  if (window.ResizeObserver) observe(new ResizeObserver(sizeSource), shell);
  const value = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )!;
  Object.defineProperty(source, "value", {
    configurable: true,
    get() {
      return value.get!.call(this);
    },
    set(v) {
      const previous = value.get!.call(this);
      value.set!.call(this, v);
      if (value.get!.call(this) !== previous) hydrate();
    },
  });
  const focus = source.focus.bind(source);
  source.focus = (options) =>
    mode === "rich" ? rich.focus(options) : focus(options);
  function toSource() {
    if (mode !== "rich") return;
    const clone = rich.cloneNode(true) as HTMLElement,
      range = savedRange;
    // Async block previews may change HTML without changing authored text.
    // Switching modes must not normalize that untouched Markdown.
    const textPoint = (node: Node, offset: number) => {
      if (node.nodeType === 3) return { node, offset };
      const next = node.childNodes[offset],
        previous = node.childNodes[offset - 1];
      const edge = (child: Node | undefined, last: boolean) => {
        if (!child) return null;
        if (child.nodeType === 3)
          return { node: child, offset: last ? child.textContent!.length : 0 };
        const walk = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
        let text, found;
        while ((text = walk.nextNode())) {
          found = text;
          if (!last) break;
        }
        return found
          ? { node: found, offset: last ? found.textContent!.length : 0 }
          : null;
      };
      return edge(next, false) || edge(previous, true);
    };
    const firstPoint =
        range && textPoint(range.startContainer, range.startOffset),
      lastPoint = range && textPoint(range.endContainer, range.endOffset);
    if (firstPoint && lastPoint && serialize(rich) === lastMarkdown) {
      const start = caretOffset(source, rich, null, undefined, firstPoint);
      const end = caretOffset(source, rich, null, undefined, lastPoint);
      const selected = window.getSelection()!,
        backward =
          selected?.focusNode === range.startContainer &&
          selected.focusOffset === range.startOffset;
      mode = "source";
      hydrate();
      source.setSelectionRange(start, end, backward ? "backward" : "forward");
      return;
    }

    const begin = "COMMUNITYSTART" + Date.now() + "MARK",
      end = "COMMUNITYEND" + Date.now() + "MARK";
    function map(node: Node) {
      const path = [];
      while (node !== rich) {
        path.unshift(
          Array.prototype.indexOf.call(node.parentNode!.childNodes, node),
        );
        node = node.parentNode!;
      }
      let target: Node = clone;
      for (const i of path) target = target.childNodes[i];
      return target;
    }
    const protectedPoint = (node: Node) =>
      (node instanceof HTMLElement ? node : node.parentElement)?.closest(
        "[data-notebook-raw]",
      );
    if (
      range &&
      !protectedPoint(range.startContainer) &&
      !protectedPoint(range.endContainer) &&
      rich.contains(range.startContainer) &&
      rich.contains(range.endContainer)
    ) {
      const r = document.createRange();
      r.setStart(map(range.startContainer), range.startOffset);
      r.setEnd(map(range.endContainer), range.endOffset);
      const tail = r.cloneRange();
      tail.collapse(false);
      tail.insertNode(document.createTextNode(end));
      r.collapse(true);
      r.insertNode(document.createTextNode(begin));
      const marked = serialize(clone),
        start = marked.indexOf(begin),
        finish = marked.indexOf(end) - begin.length;
      mode = "source";
      source.value = marked.replace(begin, "").replace(end, "");
      hydrate();
      source.setSelectionRange(Math.max(0, start), Math.max(0, finish));
    } else {
      sync();
      mode = "source";
      hydrate();
      source.setSelectionRange(source.value.length, source.value.length);
    }
  }
  toggle.addEventListener("click", () => {
    if (mode === "rich") {
      toSource();
      source.focus();
      return;
    }
    if (!renderContent(source.value)) return;
    const start = source.selectionStart,
      end = source.selectionEnd,
      direction = source.selectionDirection;
    const active = direction === "backward" ? start : end;
    const rect = caretRect(source, active);
    const viewportY = rect
      ? rect.top - source.getBoundingClientRect().top
      : source.clientHeight / 2;
    mode = "rich";
    hydrate();
    source.focus({ preventScroll: true });
    const first = caretOffset(source, rich, null, start),
      last = caretOffset(source, rich, null, end);
    if (first && last) {
      const anchor = direction === "backward" ? last : first,
        focus = direction === "backward" ? first : last;
      window
        .getSelection()!
        .setBaseAndExtent(
          anchor.startContainer,
          anchor.startOffset,
          focus.startContainer,
          focus.startOffset,
        );
      const rect = focus.getBoundingClientRect(),
        delta =
          rect.top -
          rich.getBoundingClientRect().top -
          Math.max(0, Math.min(viewportY, rich.clientHeight - rect.height));
      if (getComputedStyle(rich).overflowY === "visible")
        window.scrollBy(0, delta);
      else rich.scrollTop += delta;
      selection();
    }
  });
  function insertParallel() {
    if (source.disabled || source.readOnly || !parallelText) return;
    const wasRich = mode === "rich";
    let markdown = source.value,
      position = source.selectionStart;
    if (mode === "rich") {
      // Locate the caret in a detached clone, preserving inline formatting and
      // distinguishing identical paragraphs without touching the live selection.
      const range = savedRange,
        clone = rich.cloneNode(true) as HTMLElement,
        marker = "COMMUNITYCARET" + Date.now() + "END";
      if (range && rich.contains(range.startContainer)) {
        const path = [];
        let current = range.startContainer;
        while (current !== rich) {
          path.unshift(
            Array.prototype.indexOf.call(
              current.parentNode!.childNodes,
              current,
            ),
          );
          current = current.parentNode!;
        }
        let target: Node = clone;
        for (const index of path) target = target.childNodes[index];
        let offset = range.startOffset;
        if (target.nodeType === 1 && offset > 0) {
          target = target.childNodes[offset - 1];
          while (target.lastChild) target = target.lastChild;
          offset =
            target.nodeType === 3
              ? target.textContent!.length
              : target.childNodes.length;
          if (target.nodeName === "BR") {
            offset = Array.prototype.indexOf.call(
              target.parentNode!.childNodes,
              target,
            );
            target = target.parentNode!;
          }
        }
        const caret = document.createRange();
        caret.setStart(target, offset);
        caret.collapse(true);
        caret.insertNode(document.createTextNode(marker));
      } else clone.append(document.createTextNode(marker));
      const marked = serialize(clone);
      position = marked.indexOf(marker);
      markdown = marked.replace(marker, "");
      if (position < 0) return;
      mode = "source";
      source.value = markdown;
      hydrate();
    }
    const edit = parallelText.replacement(markdown, position);
    source.focus();
    source.setSelectionRange(edit.start, edit.end);
    if (!document.execCommand?.("insertText", false, edit.text))
      source.setRangeText(edit.text, edit.start, edit.end, "end");
    source.setSelectionRange(edit.selectStart, edit.selectEnd);
    source.dispatchEvent(new Event("input", { bubbles: true }));
    if (wasRich && renderContent(source.value)) {
      const rowIndex = markdown
        .slice(0, edit.start)
        .split("\n")
        .filter((line) => parallelText.separator(line) >= 0).length;
      mode = "rich";
      hydrate();
      rich.focus({ preventScroll: true });
      const cell = rich.querySelectorAll(".community-edit-parallel")[rowIndex]
        ?.lastElementChild;
      if (cell) {
        const range = document.createRange();
        range.selectNodeContents(cell);
        const selected = window.getSelection()!;
        selected.removeAllRanges();
        selected.addRange(range);
        selection();
      }
    }
  }
  function updateTextStyle() {
    let value = "0";
    if (mode === "source") {
      if (document.activeElement !== source) return;
      const caret =
        source.selectionDirection === "backward"
          ? source.selectionStart
          : source.selectionEnd;
      const before = source.value.slice(0, caret),
        start = before.lastIndexOf("\n") + 1;
      const line = source.value.slice(start).split("\n")[0];
      let fence = null;
      for (const previous of source.value.slice(0, start).split("\n")) {
        const match = /^\s{0,3}(`{3,}|~{3,})/.exec(previous);
        if (match) {
          if (!fence) fence = match[1];
          else if (match[1][0] === fence[0] && match[1].length >= fence.length)
            fence = null;
        }
      }
      if (!fence) {
        const content = line
          .replace(/^\s{0,3}(?:>\s*)+/, "")
          .replace(/^\s{0,3}(?:[-+*]|\d+[.)])\s+/, "");
        const heading = /^ {0,3}(#{1,6})(?:\s|$)/.exec(content);
        if (heading) value = String(heading[1].length);
        else if (/^ {0,3}-#(?:\s|$)/.test(content)) value = "subtext";
        else {
          const next = source.value
            .slice(start + line.length + 1)
            .split("\n")[0];
          if (content.trim() && /^ {0,3}(?:=+|-+)\s*$/.test(next))
            value = next.trim()[0] === "=" ? "1" : "2";
        }
      }
    } else {
      const selected = window.getSelection()!,
        node = selected?.focusNode;
      if (!node || !rich.contains(node)) return;
      const element = node instanceof HTMLElement ? node : node.parentElement;
      const block = element?.closest("p,div,li,h1,h2,h3,h4,h5,h6");
      if (block?.classList.contains("notebook-subtext")) value = "subtext";
      else if (block && /^H[1-6]$/.test(block.tagName))
        value = block.tagName[1];
    }
    const style = source
      .closest("form,dialog")
      ?.querySelector<HTMLSelectElement>(".community-writer-format select");
    if (style) style.value = value;
  }
  function selection() {
    if (typeof document === "undefined") return;
    updateTextStyle();
    if (source.disabled || source.readOnly) {
      removeColumns.hidden = true;
      return;
    }
    if (mode === "source") return;
    const s = window.getSelection()!;
    if (!s) return;
    if (document.activeElement !== removeColumns) {
      activeRow =
        mode === "rich" && rich.contains(s.anchorNode)
          ? parallelCell(s.anchorNode)?.parentElement
          : null;
      removeColumns.hidden = !activeRow;
    }
    if (
      s.rangeCount &&
      rich.contains(s.anchorNode) &&
      rich.contains(s.focusNode)
    ) {
      savedRange = s.getRangeAt(0).cloneRange();
    }
    positionColumnControl();
  }
  for (const event of ["select", "keyup", "mouseup", "focus"])
    source.addEventListener(event, selection);
  source.addEventListener("blur", () => window.setTimeout(selection, 0));
  // Read the completed native word selection, after the double-click's
  // default action (some browsers update it after mouseup).
  for (const surface of [rich, source])
    surface.addEventListener("dblclick", () => {
      window.setTimeout(selection, 0);
    });
  function positionColumnControl() {
    if (!activeRow || removeColumns.hidden) return;
    const row = activeRow.getBoundingClientRect(),
      box = shell.getBoundingClientRect(),
      surface = rich.getBoundingClientRect();
    removeColumns.style.top = row.bottom - box.top + "px";
    removeColumns.style.left =
      Math.max(
        0,
        row.left - box.left + row.width / 2 - removeColumns.offsetWidth / 2,
      ) + "px";
    removeColumns.style.visibility =
      row.bottom > surface.bottom || row.bottom < surface.top ? "hidden" : "";
  }
  rich.addEventListener("scroll", positionColumnControl, { passive: true });
  if (window.ResizeObserver)
    observe(new ResizeObserver(positionColumnControl), rich);
  removeColumns.addEventListener("mousedown", (e) => e.preventDefault());
  removeColumns.addEventListener("click", () => {
    const row = activeRow;
    if (
      mode !== "rich" ||
      !row ||
      !rich.contains(row) ||
      source.disabled ||
      source.readOnly
    )
      return;
    const marker = document.createComment("column layout");
    const lines = Array.from(row.children, (cell) => {
      const line = document.createElement("div");
      line.dir = "auto";
      line.append(
        ...Array.from(cell.childNodes, (node) => node.cloneNode(true)),
      );
      return line;
    });
    row.before(marker, ...lines);
    row.remove();
    removedColumns = { row, marker, lines };
    activeRow = null;
    removeColumns.hidden = true;
    undoColumns.hidden = false;
    rich.focus({ preventScroll: true });
    const range = document.createRange();
    range.setStartAfter(marker);
    range.collapse(true);
    const selected = window.getSelection()!;
    selected.removeAllRanges();
    selected.addRange(range);
    sync();
    selection();
    removedColumns.after = rich.innerHTML;
  });
  function undoColumnRemoval() {
    if (
      !removedColumns ||
      !rich.contains(removedColumns.marker) ||
      source.disabled ||
      source.readOnly
    )
      return false;
    const { row, marker, lines } = removedColumns;
    // Retain any edits made to the unwrapped text when restoring its layout.
    if (lines.some((line) => !rich.contains(line))) return false;
    lines.forEach((line, index) => {
      row.children[index].replaceChildren(
        ...Array.from(line.childNodes, (node) => node.cloneNode(true)),
      );
      line.remove();
    });
    marker.replaceWith(row);
    removedColumns = null;
    undoColumns.hidden = true;
    rich.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(row.firstElementChild!);
    range.collapse(true);
    const selected = window.getSelection()!;
    selected.removeAllRanges();
    selected.addRange(range);
    sync();
    selection();
    return true;
  }
  undoColumns.addEventListener("mousedown", (e) => e.preventDefault());
  undoColumns.addEventListener("click", undoColumnRemoval);
  document.addEventListener("selectionchange", selection, { signal });
  function parallelCell(node: Node | null | undefined) {
    return (node instanceof HTMLElement ? node : node?.parentElement)?.closest(
      ".community-edit-parallel-cell",
    );
  }
  function crossesColumns() {
    const s = window.getSelection()!;
    if (!s || s.isCollapsed) return false;
    const first = parallelCell(s.anchorNode),
      last = parallelCell(s.focusNode);
    return first !== last && !!(first || last);
  }
  rich.addEventListener("beforeinput", (event) => {
    if (crossesColumns()) {
      event.preventDefault();
      hint.textContent = "Edit one column at a time";
      return;
    }
    if (
      !event.defaultPrevented &&
      !event.isComposing &&
      ["insertParagraph", "insertLineBreak"].includes(event.inputType) &&
      convertTypedMarkdown(
        event.inputType === "insertLineBreak" ? "lineBreak" : true,
      )
    )
      event.preventDefault();
  });
  function formatAction(command: string, arg?: string) {
    // Source-backed formatting rebuilds the DOM. Keep it in the same
    // structural undo history instead of losing the operation on hydration.
    const wasRich = mode === "rich",
      before = rich.innerHTML,
      beforeMarkdown = source.value,
      beforePoint = formatCaret();
    const history = formatHistory,
      index = formatHistoryIndex;
    const preserveViewport = wasRich;
    const scrollParents: [HTMLElement, number, number][] = [];
    if (preserveViewport)
      for (
        let parent: HTMLElement | null = rich;
        parent;
        parent = parent.parentElement
      )
        scrollParents.push([parent, parent.scrollTop, parent.scrollLeft]);
    const scrollX = window.scrollX,
      scrollY = window.scrollY,
      minHeight = shell.style.minHeight;
    if (preserveViewport)
      shell.style.minHeight = shell.getBoundingClientRect().height + "px";
    let result;
    try {
      result = applyFormatAction(command, arg);
    } finally {
      shell.style.minHeight = minHeight;
      for (const [parent, top, left] of scrollParents) {
        parent.scrollTop = top;
        parent.scrollLeft = left;
      }
      if (preserveViewport) window.scrollTo(scrollX, scrollY);
    }
    if (
      wasRich &&
      mode === "rich" &&
      history !== formatHistory &&
      before !== rich.innerHTML
    ) {
      formatHistory = history;
      formatHistoryIndex = index;
      recordFormatChange(before, beforePoint, beforeMarkdown);
    }
    return result;
  }
  function applyFormatAction(command: string, arg?: string) {
    if (source.disabled || source.readOnly) return true;
    if (mode === "rich" && crossesColumns()) {
      hint.textContent = "Select text within one column to format";
      return true;
    }
    if (command === "wiki") {
      const range = savedRange;
      const node = range?.startContainer;
      const existing = (
        node instanceof HTMLElement ? node : node?.parentElement
      )?.closest<HTMLAnchorElement>("a[data-wiki-target]");
      const selected =
        mode === "rich"
          ? range?.toString() || ""
          : source.value.slice(source.selectionStart, source.selectionEnd);
      const target = window.prompt(
        "Internal note title",
        existing?.dataset.wikiTarget || selected,
      );
      if (target === null || !target.trim()) return true;
      const label = window.prompt(
        "Display text",
        existing?.textContent || selected || target.trim(),
      );
      if (label === null || !label.trim()) return true;
      if (/[\[\]\r\n|]/.test(target) || /[\[\]\r\n]/.test(label)) {
        hint.textContent =
          "Use a note title and display text without brackets or newlines.";
        return true;
      }
      const title = target.trim(),
        text = label.trim();
      if (mode === "source") {
        source.setRangeText(
          "[[" + title + (text === title ? "" : "|" + text) + "]]",
          source.selectionStart,
          source.selectionEnd,
          "end",
        );
        source.dispatchEvent(new Event("input", { bubbles: true }));
        return true;
      }
      rich.focus({ preventScroll: true });
      const active = window.getSelection()!;
      if (range && rich.contains(range.startContainer)) {
        active.removeAllRanges();
        active.addRange(range);
      }
      const link = document.createElement("a");
      link.dataset.wikiTarget = title;
      link.href = "/notebook?note=" + encodeURIComponent(title);
      link.title = title;
      link.textContent = text;
      if (existing) {
        const replace = document.createRange();
        replace.selectNode(existing);
        active.removeAllRanges();
        active.addRange(replace);
      }
      document.execCommand("insertHTML", false, link.outerHTML);
      sync();
      selection();
      return true;
    }
    if (command === "footnote" && mode === "rich") {
      const anchor = savedRange?.startContainer;
      if (
        (anchor instanceof HTMLElement
          ? anchor
          : anchor?.parentElement
        )?.closest(".community-footnote-body")
      ) {
        hint.textContent = "Place the footnote reference in the article text";
        return true;
      }
    }
    if (command === "divider" || command === "footnote") {
      const wasRich = mode === "rich";
      if (wasRich) toSource();
      const value = source.value,
        end = source.selectionEnd;
      let label;
      if (command === "footnote") {
        const used = new Set(
          Array.from(value.matchAll(/\[\^([^\]\s]+)\]/g), (m) => m[1]),
        );
        let number = 1;
        while (used.has(String(number))) number++;
        label = String(number);
        source.value =
          value.slice(0, end) +
          "[^" +
          label +
          "]" +
          value.slice(end) +
          "\n\n[^" +
          label +
          "]: Footnote text";
        const start = source.value.lastIndexOf("Footnote text");
        source.setSelectionRange(start, start + 13);
      } else {
        const next = value.indexOf("\n", end),
          at = next < 0 ? value.length : next;
        source.setRangeText("\n\n***\n\n", at, at, "end");
      }
      source.dispatchEvent(new Event("input", { bubbles: true }));
      if (wasRich && renderContent(source.value)) {
        mode = "rich";
        hydrate();
        rich.focus({ preventScroll: true });
        if (label) {
          const body = Array.from(
            rich.querySelectorAll<HTMLElement>("[data-footnote]"),
          )
            .find((row) => row.dataset.footnote === label)
            ?.querySelector(".community-footnote-body");
          if (body) {
            const range = document.createRange();
            range.selectNodeContents(body);
            const selected = window.getSelection()!;
            selected.removeAllRanges();
            selected.addRange(range);
            body.scrollIntoView?.({ block: "nearest" });
            selection();
          }
        }
      }
      return true;
    }
    if (command === "parallel") {
      insertParallel();
      selection();
      return true;
    }
    if (command === "style") {
      if (!/^(?:[0-6]|subtext)$/.test(String(arg))) return false;
      if (
        mode === "rich" &&
        arg !== "subtext" &&
        ![...rich.querySelectorAll(".notebook-subtext")].some((node) =>
          savedRange?.intersectsNode(node),
        ) &&
        document.execCommand
      ) {
        rich.focus({ preventScroll: true });
        if (savedRange) {
          const selected = window.getSelection()!;
          selected.removeAllRanges();
          selected.addRange(savedRange);
        }
        if (
          document.execCommand(
            "formatBlock",
            false,
            String(arg) === "0" ? "p" : "h" + arg,
          )
        ) {
          sync();
          selection();
          return true;
        }
      }
      const wasRich = mode === "rich";
      if (wasRich) toSource();
      const selectionStart = source.selectionStart,
        selectionEnd = source.selectionEnd;
      const value = source.value,
        start = source.selectionStart
          ? value.lastIndexOf("\n", source.selectionStart - 1) + 1
          : 0;
      const last =
        source.selectionEnd > source.selectionStart &&
        value[source.selectionEnd - 1] === "\n"
          ? source.selectionEnd - 1
          : source.selectionEnd;
      const next = value.indexOf("\n", last),
        end = next < 0 ? value.length : next;
      const prefix =
        arg === "subtext"
          ? "-# "
          : String(arg) === "0"
            ? ""
            : "#".repeat(Number(arg)) + " ";
      const text = value
        .slice(start, end)
        .split("\n")
        .map((line) =>
          line.replace(
            /^([ \t]*(?:>[ \t]*)*(?:(?:[-+*]|\d+[.)])[ \t]+)?(?:\[\^[^\]\s]+\]:[ \t]*)?)(.*)$/,
            (_, indent, body) =>
              indent + prefix + body.replace(/^(?:#{1,6}|-#)\s+/, ""),
          ),
        )
        .join("\n");
      const delta = text.length - (end - start),
        firstDelta =
          text.split("\n")[0].length -
          value.slice(start, end).split("\n")[0].length;
      source.setRangeText(text, start, end, "select");
      source.dispatchEvent(new Event("input", { bubbles: true }));
      if (wasRich && renderContent(source.value)) {
        restoreFormattedSelection(
          selectionStart + firstDelta,
          selectionEnd + delta,
        );
      }
      return true;
    }
    if (command === "center") {
      if (mode === "rich") {
        const node = savedRange?.startContainer,
          element = node instanceof HTMLElement ? node : node?.parentElement;
        const centered = element?.closest("center");
        if (
          centered &&
          savedRange &&
          centered.contains(savedRange.endContainer)
        ) {
          const before = rich.innerHTML,
            beforeMarkdown = source.value,
            beforePoint = formatCaret(),
            range = savedRange.cloneRange();
          centered.replaceWith(...centered.childNodes);
          rich.focus({ preventScroll: true });
          window.getSelection()!.removeAllRanges();
          window.getSelection()!.addRange(range);
          sync();
          selection();
          recordFormatChange(before, beforePoint, beforeMarkdown);
          return true;
        }
      }
      const wasRich = mode === "rich";
      if (wasRich) toSource();
      const selectionStart = source.selectionStart,
        selectionEnd = source.selectionEnd;
      const value = source.value,
        start = source.selectionStart
          ? value.lastIndexOf("\n", source.selectionStart - 1) + 1
          : 0;
      const last =
        source.selectionEnd > source.selectionStart &&
        value[source.selectionEnd - 1] === "\n"
          ? source.selectionEnd - 1
          : source.selectionEnd;
      const next = value.indexOf("\n", last),
        end = next < 0 ? value.length : next;
      const centeredSource = /^([ \t]*)<center>\n([\s\S]*)\n\1<\/center>$/.exec(
        value.slice(start, end),
      );
      if (centeredSource) {
        source.setRangeText(centeredSource[2], start, end, "select");
        source.dispatchEvent(new Event("input", { bubbles: true }));
        if (wasRich && renderContent(source.value))
          restoreFormattedSelection(start, start + centeredSource[2].length);
        return true;
      }
      const lines = value.slice(start, end).split("\n");
      const lead = /^([ \t]*)(\[\^[^\]\s]+\]:[ \t]*)?/.exec(lines[0])!;
      const indent = lead[2] ? lead[1] + "    " : lead[1];
      lines[0] = lines[0].slice(lead[0].length);
      for (let i = 1; i < lines.length; i++)
        if (indent && lines[i].startsWith(indent))
          lines[i] = lines[i].slice(indent.length);
      source.setRangeText(
        lead[0] +
          "<center>\n" +
          lines.map((line) => indent + line).join("\n") +
          "\n" +
          indent +
          "</center>",
        start,
        end,
        "select",
      );
      source.dispatchEvent(new Event("input", { bubbles: true }));
      if (wasRich && renderContent(source.value)) {
        restoreFormattedSelection(
          selectionStart + 9 + indent.length,
          selectionEnd + 9 + indent.length,
        );
      }
      return true;
    }
    if (command === "removeFormat") {
      const wasRich = mode === "rich",
        before = rich.innerHTML,
        beforeMarkdown = source.value,
        beforePoint = wasRich ? formatCaret() : null;
      if (wasRich) toSource();
      const start = source.selectionStart,
        end = source.selectionEnd,
        value = source.value;
      const begin = start ? value.lastIndexOf("\n", start - 1) + 1 : 0;
      const last = end > start && value[end - 1] === "\n" ? end - 1 : end,
        next = value.indexOf("\n", last),
        finish = next < 0 ? value.length : next;
      const text = value
        .slice(begin, finish)
        .split("\n")
        .map(plainMarkdownLine)
        .join("\n");
      const caret =
        begin +
        Math.min(
          text.length,
          plainMarkdownLine(value.slice(begin, start)).replace(/[*_~^`]/g, "")
            .length,
        );
      source.setRangeText(text, begin, finish, "select");
      source.dispatchEvent(new Event("input", { bubbles: true }));
      if (wasRich) {
        restoreFormattedSelection(
          start === end ? caret : begin,
          start === end ? caret : begin + text.length,
        );
        recordFormatChange(before, beforePoint, beforeMarkdown);
      } else selection();
      return true;
    }
    const richSpeech = command === "propheticSpeech" && mode === "rich";
    const richItalic =
      command === "italic" &&
      mode === "rich" &&
      savedRange &&
      !savedRange.collapsed;
    const richQuote =
      command === "formatBlock" && arg === "blockquote" && mode === "rich";
    if (
      (command === "underline" || richQuote || richSpeech || richItalic) &&
      mode === "rich"
    )
      toSource();
    if (mode !== "rich") {
      const start = source.selectionStart,
        end = source.selectionEnd,
        value = source.value;
      const selected = value.slice(start, end),
        markers: Record<string, string> = {
          bold: "**",
          italic: "_",
          propheticSpeech: "*",
          strikeThrough: "~~",
          code: "`",
          underline: "__",
          highlight: "==",
        };
      let text;
      if (markers[command] && shortcuts) {
        const marker = markers[command];
        let edit =
          start === end
            ? {
                start,
                end,
                text: marker + "text" + marker,
                selectStart: start + marker.length,
                selectEnd: start + marker.length + 4,
              }
            : shortcuts.replacement(value, start, end, marker);
        if (command === "italic" || command === "propheticSpeech") {
          const other = command === "italic" ? "*" : "_";
          if (
            start > 0 &&
            value[start - 1] === other &&
            value[end] === other &&
            value[start - 2] !== other &&
            value[end + 1] !== other
          ) {
            edit = {
              start: start - 1,
              end: end + 1,
              text: marker + selected + marker,
              selectStart: start,
              selectEnd: end,
            };
          }
        }
        if (!edit) return true;
        source.setRangeText(edit.text, edit.start, edit.end, "end");
        source.setSelectionRange(edit.selectStart, edit.selectEnd);
        source.dispatchEvent(new Event("input", { bubbles: true }));
        if (richSpeech || richItalic)
          restoreFormattedSelection(edit.selectStart, edit.selectEnd);
        else selection();
        return true;
      }
      if (command === "subscript" || command === "superscript") {
        const marker = command === "subscript" ? "~" : "^";
        text = marker + escape(selected).replace(/ /g, "\\ ") + marker;
      } else if (markers[command])
        text = markers[command] + selected + markers[command];
      else if (command === "link") {
        const url = window.prompt("Link URL", "https://");
        if (!url) return true;
        if (!safeLink(url)) {
          hint.textContent = "Use an http, https, or mailto link.";
          return true;
        }
        text =
          "[" +
          selected +
          "](" +
          url.replace(/\(/g, "%28").replace(/\)/g, "%29") +
          ")";
      } else if (
        ["insertUnorderedList", "insertOrderedList", "formatBlock"].includes(
          command,
        )
      ) {
        const begin = start ? value.lastIndexOf("\n", start - 1) + 1 : 0;
        const last = end > start && value[end - 1] === "\n" ? end - 1 : end,
          stop = value.indexOf("\n", last);
        const finish = stop < 0 ? value.length : stop,
          lines = value.slice(begin, finish).split("\n");
        const pattern =
          command === "formatBlock"
            ? /^(\s*)> ?/
            : command === "insertOrderedList"
              ? /^(\s*)\d+[.)] +/
              : /^(\s*)[-+*] +/;
        const already = lines.every(
          (line) => !line.trim() || pattern.test(line),
        );
        text = lines
          .map((line, i) => {
            if (!line.trim()) return line;
            if (already) return line.replace(pattern, "$1");
            const match = /^([ \t]*)(.*)$/.exec(line)!;
            const body =
              command === "formatBlock"
                ? match[2]
                : match[2].replace(/^(?:[-+*]|\d+[.)]) +/, "");
            return (
              match[1] +
              (command === "formatBlock"
                ? "> "
                : command === "insertOrderedList"
                  ? i + 1 + ". "
                  : "- ") +
              body
            );
          })
          .join("\n");
        const firstDelta = text.split("\n")[0].length - lines[0].length,
          delta = text.length - (finish - begin);
        source.setRangeText(text, begin, finish, "select");
        source.dispatchEvent(new Event("input", { bubbles: true }));
        if (richQuote)
          restoreFormattedSelection(start + firstDelta, end + delta);
        else selection();
        return true;
      } else return false;
      source.setRangeText(text, start, end, "select");
      source.dispatchEvent(new Event("input", { bubbles: true }));
      selection();
      return true;
    }
    if (!savedRange) {
      rich.focus({ preventScroll: true });
      selection();
    }
    if (!savedRange) return true;
    const s = window.getSelection()!;
    rich.focus({ preventScroll: true });
    s.removeAllRanges();
    s.addRange(savedRange);
    if (command === "highlight") {
      const range = s.getRangeAt(0),
        node = range.startContainer;
      const existing = (
        node instanceof HTMLElement ? node : node.parentElement
      )?.closest("mark");
      if (existing && existing.contains(range.endContainer)) {
        const before = rich.innerHTML,
          beforeMarkdown = source.value,
          beforePoint = formatCaret();
        const left = existing.cloneNode(false) as HTMLElement,
          right = existing.cloneNode(false) as HTMLElement,
          edge = document.createRange();
        edge.selectNodeContents(existing);
        edge.setEnd(range.startContainer, range.startOffset);
        left.append(edge.cloneContents());
        edge.selectNodeContents(existing);
        edge.setStart(range.endContainer, range.endOffset);
        right.append(edge.cloneContents());
        const middle = document.createElement("span");
        middle.append(range.cloneContents());
        if (range.collapsed) {
          middle.append(...existing.childNodes);
          existing.replaceWith(middle);
        } else
          existing.replaceWith(
            ...(left.textContent ? [left] : []),
            middle,
            ...(right.textContent ? [right] : []),
          );
        const first = middle.firstChild,
          last = middle.lastChild;
        middle.replaceWith(...middle.childNodes);
        if (first && last) {
          const selected = document.createRange();
          selected.setStartBefore(first);
          selected.setEndAfter(last);
          s.removeAllRanges();
          s.addRange(selected);
        }
        sync();
        selection();
        recordFormatChange(before, beforePoint, beforeMarkdown);
        return true;
      } else {
        const mark = document.createElement("mark");
        mark.dataset.editorInserted = "true";
        mark.append(range.cloneContents());
        document.execCommand("insertHTML", false, mark.outerHTML);
        const inserted = rich.querySelector("mark[data-editor-inserted]");
        if (inserted) {
          inserted.removeAttribute("data-editor-inserted");
          const selected = document.createRange();
          selected.selectNodeContents(inserted);
          s.removeAllRanges();
          s.addRange(selected);
        }
      }
    } else if (command === "code") {
      const code = document.createElement("code");
      code.textContent = s.toString();
      document.execCommand("insertHTML", false, code.outerHTML);
    } else if (command === "link") {
      const url = window.prompt("Link URL", "https://");
      if (!url) return true;
      if (!safeLink(url)) {
        hint.textContent = "Use an http, https, or mailto link.";
        return true;
      }
      document.execCommand("createLink", false, url);
    } else document.execCommand(command, false, arg);
    sync();
    selection();
    return true;
  }
  rich.addEventListener("click", (event) => {
    const link =
      event.target instanceof Element && event.target.closest("a[href]");
    if (
      !link ||
      !rich.contains(link) ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.detail > 1 ||
      !window.getSelection()!?.isCollapsed
    )
      return;
    const href = safeLink(link.getAttribute("href"));
    if (!href) return;
    event.preventDefault();
    event.stopPropagation();
    if (href.startsWith("#")) {
      const target = document.getElementById(href.slice(1));
      if (target && rich.contains(target))
        target.scrollIntoView({ block: "nearest" });
    } else window.open(href, "_blank", "noopener,noreferrer");
  });
  rich.addEventListener("focus", selection);
  rich.addEventListener("keyup", selection);
  rich.addEventListener("mouseup", selection);
  rich.addEventListener("compositionstart", () => {
    composing = true;
  });
  rich.addEventListener("compositionend", () => {
    composing = false;
    sync();
  });
  rich.addEventListener("input", (event) => {
    if (!composing) {
      if (event.inputType === "insertText") convertTypedMarkdown();
      sync();
    }
  });
  // Import only document formatting. Rebuild clipboard HTML with an allowlist
  // before serializing it; never insert external styles, handlers or embeds.
  function clipboardDocument(html: string) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const root = document.createElement("div");
    root.dataset.propheticSpeech = "";
    const allowed = new Set(
      "P DIV BR H1 H2 H3 H4 H5 H6 BLOCKQUOTE UL OL LI STRONG B EM I U S STRIKE DEL MARK SUB SUP CODE PRE HR A CENTER SPAN".split(
        " ",
      ),
    );
    function append(node: Node, parent: HTMLElement) {
      if (node instanceof Text) {
        parent.append(document.createTextNode(node.data));
        return;
      }
      if (
        !(node instanceof HTMLElement) ||
        /^(SCRIPT|STYLE|IFRAME|OBJECT|SVG|MATH|BUTTON|INPUT|IMG|VIDEO|AUDIO|NOSCRIPT)$/.test(
          node.tagName,
        )
      )
        return;
      const el = document.createElement(
        allowed.has(node.tagName) ? node.tagName.toLowerCase() : "span",
      );
      if (node.tagName === "A") {
        const href = safeLink(node.getAttribute("href"));
        if (href) el.setAttribute("href", href);
      }
      if (
        node.tagName === "OL" &&
        /^\d+$/.test(node.getAttribute("start") || "")
      )
        el.setAttribute("start", node.getAttribute("start")!);
      for (const name of [
        "notebook-subtext",
        "source-prophetic-speech",
        "source-italic",
      ])
        if (node.classList.contains(name)) el.classList.add(name);
      let target = el;
      // Word processors commonly export span styles instead of semantic tags.
      const style = node.style;
      for (const [enabled, tag] of [
        [/^(bold|[6-9]00)$/.test(style.fontWeight), "strong"],
        [style.fontStyle === "italic", "em"],
        [/underline/.test(style.textDecoration), "u"],
        [/line-through/.test(style.textDecoration), "s"],
      ] as const) {
        if (enabled) {
          const wrapper = document.createElement(tag);
          target.append(wrapper);
          target = wrapper;
        }
      }
      for (const child of node.childNodes) append(child, target);
      if (node.tagName === "PRE")
        el.dataset.notebookRaw = "```\n" + node.textContent + "\n```";
      parent.append(el);
    }
    for (const child of template.content.childNodes) append(child, root);
    return root;
  }
  function copyFormatted(event: ClipboardEvent, cut = false) {
    const selected = window.getSelection()!;
    if (
      !event.clipboardData ||
      !selected?.rangeCount ||
      selected.isCollapsed ||
      !rich.contains(selected.anchorNode) ||
      !rich.contains(selected.focusNode)
    )
      return;
    const range = selected.getRangeAt(0),
      root = document.createElement("div");
    root.dataset.propheticSpeech = "";
    root.append(range.cloneContents());
    // cloneContents omits the common ancestor's formatting on partial copies.
    let ancestor: Node | null = range.commonAncestorContainer;
    if (ancestor.nodeType === 3) ancestor = ancestor.parentElement;
    while (ancestor && ancestor !== rich) {
      const wrapper = ancestor.cloneNode(false) as HTMLElement;
      wrapper.append(...root.childNodes);
      root.append(wrapper);
      ancestor = ancestor.parentElement;
    }
    event.preventDefault();
    event.clipboardData.setData("text/plain", selected.toString());
    event.clipboardData.setData(
      "text/html",
      clipboardDocument(root.innerHTML).innerHTML,
    );
    event.clipboardData.setData("text/x-hadithdb-markdown", serialize(root));
    if (cut && !source.disabled && !source.readOnly) {
      document.execCommand("delete");
      sync();
      selection();
    }
  }
  rich.addEventListener("copy", (event) => copyFormatted(event));
  rich.addEventListener("cut", (event) => copyFormatted(event, true));
  rich.addEventListener("paste", (event) => {
    event.preventDefault();
    if (source.disabled || source.readOnly || !event.clipboardData) return;
    if (crossesColumns()) {
      hint.textContent = "Paste into one column at a time";
      return;
    }
    if (
      Array.from(event.clipboardData?.items || []).some(
        (item) => item.kind === "file" && item.type.startsWith("image/"),
      )
    ) {
      toSource();
      source.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: event.clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
      return;
    }
    const markdown =
      event.clipboardData.getData("text/x-hadithdb-markdown") ||
      event.clipboardData.getData("text/x-islamdb-markdown");
    const html = event.clipboardData.getData("text/html");
    if (markdown || html) {
      const formatted = renderContent(
        markdown || serialize(clipboardDocument(html)),
      );
      const cell = parallelCell(window.getSelection()!?.anchorNode);
      if (
        formatted?.childNodes.length &&
        !(
          cell &&
          formatted.querySelector(
            ".community-edit-parallel,[data-notebook-raw],table",
          )
        )
      ) {
        const holder = document.createElement("div");
        holder.append(...formatted.childNodes);
        if (cell) {
          holder
            .querySelectorAll("br,hr")
            .forEach((node) => node.replaceWith(document.createTextNode(" ")));
          [
            ...holder.querySelectorAll(
              "p,div,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,li,center",
            ),
          ]
            .reverse()
            .forEach((node) =>
              node.replaceWith(
                ...node.childNodes,
                document.createTextNode(" "),
              ),
            );
        }
        const single =
          holder.children.length === 1 &&
          holder.firstElementChild!.matches("p:not(.notebook-subtext)");
        document.execCommand(
          "insertHTML",
          false,
          single ? holder.firstElementChild!.innerHTML : holder.innerHTML,
        );
        sync();
        selection();
        return;
      }
    }
    const text = event.clipboardData.getData("text/plain");
    document.execCommand(
      "insertText",
      false,
      parallelCell(window.getSelection()!?.anchorNode)
        ? text.replace(/\r?\n/g, " ")
        : text,
    );
    sync();
  });
  rich.addEventListener("dragover", (event) => {
    if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
  });
  rich.addEventListener("drop", (event) => {
    event.preventDefault();
    if (event.dataTransfer?.files.length) {
      toSource();
      source.dispatchEvent(
        new DragEvent("drop", {
          dataTransfer: event.dataTransfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  });
  // Convert only newly typed syntax at the caret. Never reparse the document:
  // existing escaped literals, advanced blocks and unrelated selections stay intact.
  function convertTypedMarkdown(enter: boolean | "lineBreak" = false) {
    const selected = window.getSelection()!,
      node = selected?.anchorNode;
    if (
      composing ||
      source.disabled ||
      source.readOnly ||
      !selected?.isCollapsed ||
      !node ||
      ![1, 3].includes(node.nodeType) ||
      !rich.contains(node)
    )
      return false;
    const element = node instanceof HTMLElement ? node : node.parentElement;
    if (
      !element ||
      element.closest(
        'pre,code,a,[data-notebook-raw],[contenteditable="false"]',
      )
    )
      return false;
    const offset = selected.anchorOffset,
      prefix =
        node instanceof Text
          ? node.data.slice(0, offset).replace(/\u00a0/g, " ")
          : "";
    const line = element.closest(
      ".notebook-rich-line,p,div,h1,h2,h3,h4,h5,h6,li",
    );
    if (!line) return false;
    // Work on the logical line, including soft breaks and native Enter's BR.
    const caretRange = selected.getRangeAt(0),
      segment = document.createRange();
    segment.selectNodeContents(line);
    let priorBreak = null,
      nextBreak = null;
    const walker = document.createTreeWalker(
        line,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      ),
      breaks: { start: [Node, number]; end: [Node, number] }[] = [];
    while (walker.nextNode()) {
      const part = walker.currentNode;
      if (part instanceof Text) {
        for (
          let at = part.data.indexOf("\n");
          at >= 0;
          at = part.data.indexOf("\n", at + 1)
        )
          breaks.push({ start: [part, at], end: [part, at + 1] });
      } else if (part instanceof HTMLBRElement && part.parentNode) {
        const at = Array.prototype.indexOf.call(
          part.parentNode.childNodes,
          part,
        );
        breaks.push({
          start: [part.parentNode, at],
          end: [part.parentNode, at + 1],
        });
      }
    }
    for (const boundary of breaks) {
      if (caretRange.comparePoint(...boundary.start) < 0) priorBreak = boundary;
      else {
        nextBreak = boundary;
        break;
      }
    }
    if (priorBreak) segment.setStart(...priorBreak.end);
    if (nextBreak) segment.setEnd(...nextBreak.start);
    const lineRange = segment.cloneRange();
    lineRange.setEnd(node, offset);
    const linePrefix = lineRange
      .toString()
      .replace(/\u00a0/g, " ")
      .replace(/\u200b/g, "");
    const atLineEnd =
      segment
        .toString()
        .replace(/\u00a0/g, " ")
        .replace(/\u200b/g, "") === linePrefix;
    const plain = !segment
      .cloneContents()
      .querySelector(
        "p,div,h1,h2,h3,h4,h5,h6,strong,em,u,s,mark,code,a,ul,ol,blockquote,pre,table",
      );
    const blockLine =
      (line.matches("p,div") ||
        line.classList.contains("notebook-rich-line")) &&
      !parallelCell(node);
    let match,
      replacement,
      from = 0,
      to = offset,
      target,
      inline = false;
    const make = (tag: string) => document.createElement(tag);
    if (
      plain &&
      !parallelCell(node) &&
      (match = /^(#{1,6}|-#|>|[-+*]|\d+[.)]) $/.exec(linePrefix)) &&
      !enter &&
      blockLine
    ) {
      const marker = match[1];
      if (marker === "-#") {
        replacement = make("p");
        replacement.className = "notebook-subtext";
      } else if (marker[0] === "#") replacement = make("h" + marker.length);
      else if (marker === ">") {
        replacement = make("blockquote");
        replacement.append(make("p"));
      } else {
        replacement = make(/^\d/.test(marker) ? "ol" : "ul");
        if (replacement instanceof HTMLOListElement)
          replacement.start = parseInt(marker, 10);
        replacement.append(make("li"));
      }
      target = replacement.lastElementChild || replacement;
      const tail = segment.cloneRange();
      tail.setStart(node, offset);
      target.append(tail.cloneContents());
      if (!target.textContent) target.append(make("br"));
    } else if (
      enter &&
      /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/.test(linePrefix) &&
      atLineEnd &&
      blockLine &&
      !segment.cloneContents().querySelector("code,pre,a,[data-notebook-raw]")
    ) {
      replacement = document.createDocumentFragment();
      target = make("p");
      target.append(make("br"));
      replacement.append(make("hr"), target);
    } else if (
      (enter === true || (!enter && /\|\| $/.test(linePrefix))) &&
      atLineEnd &&
      plain &&
      blockLine &&
      parallelText?.separator(linePrefix) >= 0
    ) {
      const rendered = render(
        linePrefix,
        source.dataset.propheticSpeech !== undefined,
      );
      if (!rendered?.querySelector(".community-edit-parallel")) return false;
      replacement = document.createDocumentFragment();
      replacement.append(...rendered.childNodes);
      if (enter) {
        target = make("p");
        target.append(make("br"));
        replacement.append(target);
      } else
        target = replacement.querySelector(
          ".community-edit-parallel-cell:last-child",
        );
    } else if (!enter && node.nodeType === 3) {
      // A boundary before the opener prevents intraword underscores and a
      // partial **bold** sequence from being mistaken for single emphasis.
      match =
        /(^|[\s(])((\*\*|__|~~|==|\*|_)(?=\S)([^\n]+?\S|\S)\3|`([^`\n]+)`|\[\[([^\]\n]+)\]\]|\[([^\]\n]+)\]\(([^\s)]+)\))([ \u00a0]?)$/.exec(
          prefix,
        );
      if (!match) {
        const custom = /(?<![\\~^])([~^])([^~^\n]+)\1$/.exec(prefix);
        if (custom)
          match = Object.assign(
            [custom[0], "", custom[0], "", "", "", "", "", "", ""],
            { index: custom.index },
          );
      }
      if (
        !match ||
        /\\/.test(match[2]) ||
        (match[3] &&
          (match[4].startsWith(match[3][0]) || match[4].endsWith(match[3][0])))
      )
        return false;
      from = match.index + match[1].length;
      to = offset - match[9].length;
      if ((prefix.slice(0, from).match(/(?<!\\)`/g) || []).length % 2)
        return false;
      const typed = /^[~^](?![~^])/.test(match[2])
        ? match[2].replace(/ /g, "\\ ")
        : match[2];
      const rendered = render(
        typed,
        source.dataset.propheticSpeech !== undefined,
      );
      const paragraph = rendered?.firstElementChild;
      if (
        !paragraph?.matches("p") ||
        !paragraph.querySelector("strong,em,u,s,del,mark,code,a,sub,sup")
      )
        return false;
      replacement = document.createDocumentFragment();
      replacement.append(...paragraph.childNodes);
      inline = true;
    } else return false;
    if (!inline && !target) return false;
    const before = rich.innerHTML,
      beforePoint = formatCaret();
    // Capture the literal typed form for Undo, even before the input handler syncs.
    const beforeMarkdown = serialize(rich),
      scroll: [HTMLElement, number, number][] = [];
    for (
      let parent: HTMLElement | null = rich;
      parent;
      parent = parent.parentElement
    )
      scroll.push([parent, parent.scrollTop, parent.scrollLeft]);
    const x = window.scrollX,
      y = window.scrollY;
    if (inline) {
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, offset);
      range.deleteContents();
      const boundary = make("span");
      boundary.dataset.markdownBoundary = "";
      // A temporary caret boundary prevents Chrome from inheriting the
      // preceding inline style. sync removes it as soon as typing resumes;
      // serialize never stores the boundary character.
      const caret = document.createTextNode(
        "\u200b" + prefix.slice(to, offset),
      );
      boundary.append(caret);
      replacement.append(boundary);
      range.insertNode(replacement);
      selected.setBaseAndExtent(caret, caret.length, caret, caret.length);
    } else {
      const container = line.classList.contains("notebook-rich-line")
        ? line.parentElement!
        : line;
      const leading = document.createRange(),
        trailing = document.createRange();
      leading.selectNodeContents(container);
      trailing.selectNodeContents(container);
      if (priorBreak) leading.setEnd(...priorBreak.start);
      else leading.setEnd(segment.startContainer, segment.startOffset);
      if (nextBreak) trailing.setStart(...nextBreak.end);
      else trailing.setStart(segment.endContainer, segment.endOffset);
      const before = leading.cloneContents(),
        after = trailing.cloneContents(),
        parts = document.createDocumentFragment();
      const appendPart = (fragment: DocumentFragment) => {
        if (!fragment.textContent && !fragment.querySelector("img,hr,table"))
          return;
        const p = make("p");
        p.dir = "auto";
        p.append(fragment);
        parts.append(p);
      };
      appendPart(before);
      parts.append(replacement);
      appendPart(after);
      if (container === rich) container.replaceChildren(parts);
      else container.replaceWith(parts);
      const range = document.createRange();
      range.selectNodeContents(target!);
      range.collapse(true);
      selected.removeAllRanges();
      selected.addRange(range);
    }
    sync();
    selection();
    recordFormatChange(before, beforePoint, beforeMarkdown);
    for (const [parent, top, left] of scroll) {
      parent.scrollTop = top;
      parent.scrollLeft = left;
    }
    if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
    return true;
  }
  function recordFormatChange(
    before: string,
    beforePoint: Caret | null,
    beforeMarkdown: string,
  ) {
    formatHistory.splice(formatHistoryIndex);
    formatHistory.push({
      before,
      after: rich.innerHTML,
      beforeMarkdown,
      afterMarkdown: source.value,
      beforePoint,
      afterPoint: formatCaret(),
    });
    if (formatHistory.length > 100) formatHistory.shift();
    formatHistoryIndex = formatHistory.length;
  }
  function restoreFormattedSelection(start: number, end: number) {
    mode = "rich";
    hydrate();
    rich.focus({ preventScroll: true });
    const first = caretOffset(source, rich, null, start),
      last = caretOffset(source, rich, null, end);
    if (first && last)
      window
        .getSelection()!
        .setBaseAndExtent(
          first.startContainer,
          first.startOffset,
          last.startContainer,
          last.startOffset,
        );
    selection();
  }
  function formatCaret() {
    const selected = window.getSelection()!,
      path = [];
    let node = selected?.anchorNode;
    if (!node || !rich.contains(node)) return null;
    const offset = selected.anchorOffset;
    while (node !== rich) {
      path.unshift(
        Array.prototype.indexOf.call(node.parentNode!.childNodes, node),
      );
      node = node.parentNode!;
    }
    return { path, offset };
  }
  function restoreFormatCaret(point: Caret | null) {
    if (!point) return;
    let node: Node = rich;
    for (const index of point.path) {
      node = node.childNodes[index];
      if (!node) return;
    }
    window
      .getSelection()!
      .setBaseAndExtent(node, point.offset, node, point.offset);
  }
  function unwrapFormattingLine(selected: Selection | null) {
    if (
      !selected?.isCollapsed ||
      !selected.anchorNode ||
      !rich.contains(selected.anchorNode)
    )
      return false;
    const element =
      selected.anchorNode instanceof HTMLElement
        ? selected.anchorNode
        : selected.anchorNode.parentElement;
    if (!element || element.closest("[data-notebook-raw]")) return false;
    const line = element.closest<HTMLElement>(
      ".notebook-rich-line,p,li,h1,h2,h3,h4,h5,h6",
    );
    if (!line || !line.firstChild) return false;
    const prefix = document.createRange();
    prefix.selectNodeContents(line);
    prefix.setEnd(selected.anchorNode, selected.anchorOffset);
    if (prefix.toString().length) return false;
    // Remove the nearest block style, splitting its container at authored
    // line boundaries. Other lines and inline emphasis remain untouched.
    const block = line.closest(
      "h1,h2,h3,h4,h5,h6,.notebook-subtext,blockquote,center,li",
    );
    const inlineSelector =
      "strong,b,em,i,u,s,strike,del,mark,code,sub,sup:not([data-footnote-ref])";
    if (!block && !line.querySelector(inlineSelector)) return false;
    const container =
      block?.tagName === "LI"
        ? block.parentElement
        : block ||
          (line.classList.contains("notebook-rich-line")
            ? line.parentElement!
            : line);
    if (!container || !rich.contains(container)) return false;
    const before = container.cloneNode(false) as HTMLElement,
      after = container.cloneNode(false) as HTMLElement,
      range = document.createRange();
    range.selectNodeContents(container);
    range.setEndBefore(line === container ? container.firstChild! : line);
    before.append(range.cloneContents());
    range.selectNodeContents(container);
    if (line === container) range.collapse(false);
    else range.setStartAfter(line);
    after.append(range.cloneContents());
    const paragraph = document.createElement("p");
    paragraph.dir = line.dir || "auto";
    paragraph.dataset.unwrappedFormattingLine = "true";
    paragraph.append(
      ...Array.from(line.childNodes, (node) => node.cloneNode(true)),
    );
    // Nested lists stay structural siblings, never children of a paragraph.
    const trailing = [];
    if (line.tagName === "LI")
      for (const child of [...paragraph.children])
        if (/^(UL|OL)$/.test(child.tagName)) {
          trailing.push(child);
          child.remove();
        }
    if (!block)
      paragraph.querySelectorAll(inlineSelector).forEach((node) => {
        if (!node.hasAttribute("data-footnote-ref"))
          node.replaceWith(...node.childNodes);
      });
    if (after instanceof HTMLOListElement) {
      const item = line.closest("li"),
        index = [...container.children].indexOf(item!);
      after.start =
        (Number(container.getAttribute("start")) || 1) +
        index +
        (line === item ? 1 : 0);
    }
    const replacement = document.createElement("div");
    const hasContent = (el: Element) =>
      el.textContent.trim() || el.querySelector("img,hr,table,pre");
    if (hasContent(before)) replacement.append(before);
    replacement.append(paragraph, ...trailing);
    if (hasContent(after)) replacement.append(after);
    const beforeHTML = rich.innerHTML,
      beforeMarkdown = source.value,
      beforePoint = formatCaret();
    container.replaceWith(...replacement.childNodes);
    const inserted = rich.querySelector("[data-unwrapped-formatting-line]");
    if (inserted) {
      inserted.removeAttribute("data-unwrapped-formatting-line");
      const caret = document.createRange();
      caret.selectNodeContents(inserted);
      caret.collapse(true);
      selected.removeAllRanges();
      selected.addRange(caret);
    }
    sync();
    selection();
    recordFormatChange(beforeHTML, beforePoint, beforeMarkdown);
    return true;
  }
  function indentListSelection(selected: Selection | null, outdent: boolean) {
    if (!selected?.rangeCount) return false;
    const element = (node: Node) =>
      node instanceof HTMLElement ? node : node?.parentElement;
    const range = selected.getRangeAt(0),
      first = element(range.startContainer)?.closest("li"),
      last = element(range.endContainer)?.closest("li");
    if (
      !first ||
      !last ||
      !rich.contains(first) ||
      first.parentElement !== last.parentElement
    )
      return false;
    const list = first.parentElement!,
      items = Array.from(list.children),
      start = items.indexOf(first),
      end = items.indexOf(last);
    if (!list.matches("ul,ol") || start < 0 || end < start) return false;
    const moving = items.slice(start, end + 1);
    if (moving.some((item) => item.tagName !== "LI")) return false;
    const parentItem = list.parentElement?.closest("li");
    if (
      outdent
        ? !parentItem || !rich.contains(parentItem)
        : !first.previousElementSibling?.matches("li")
    )
      return true;
    const before = rich.innerHTML,
      beforeMarkdown = source.value,
      beforePoint = formatCaret();
    const anchor = selected.anchorNode,
      anchorOffset = selected.anchorOffset,
      focus = selected.focusNode,
      focusOffset = selected.focusOffset;
    if (outdent) {
      // Following siblings remain beneath the last moved item, preserving order.
      const trailing = items.slice(end + 1);
      if (trailing.length) {
        const tail = list.cloneNode(false) as HTMLElement;
        tail.removeAttribute("id");
        tail.append(...trailing);
        last.append(tail);
      }
      parentItem!.after(...moving);
      if (!list.children.length) list.remove();
    } else {
      const previous = first.previousElementSibling!;
      let nested = previous.lastElementChild;
      if (!nested || nested.tagName !== list.tagName) {
        nested = document.createElement(list.tagName);
        previous.append(nested);
      }
      nested.append(...moving);
    }
    if (anchor && focus)
      selected.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset);
    sync();
    selection();
    recordFormatChange(before, beforePoint, beforeMarkdown);
    return true;
  }
  rich.addEventListener("keydown", (event) => {
    if (source.disabled || source.readOnly) return;
    if (
      event.key === "Enter" &&
      !event.isComposing &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      convertTypedMarkdown(event.shiftKey ? "lineBreak" : true)
    ) {
      event.preventDefault();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      const change =
        formatHistory[
          event.shiftKey ? formatHistoryIndex : formatHistoryIndex - 1
        ];
      if (
        change &&
        rich.innerHTML === (event.shiftKey ? change.before : change.after)
      ) {
        event.preventDefault();
        const scroll: [HTMLElement, number, number][] = [];
        for (
          let parent: HTMLElement | null = rich;
          parent;
          parent = parent.parentElement
        )
          scroll.push([parent, parent.scrollTop, parent.scrollLeft]);
        rich.innerHTML = event.shiftKey ? change.after : change.before;
        restoreFormatCaret(
          event.shiftKey ? change.afterPoint : change.beforePoint,
        );
        formatHistoryIndex += event.shiftKey ? 1 : -1;
        sync();
        const markdown = event.shiftKey
          ? change.afterMarkdown
          : change.beforeMarkdown;
        if (source.value !== markdown) {
          syncing = true;
          source.value = markdown;
          source.dispatchEvent(new Event("input", { bubbles: true }));
          syncing = false;
        }
        selection();
        for (const [parent, top, left] of scroll) {
          parent.scrollTop = top;
          parent.scrollLeft = left;
        }
        return;
      }
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.shiftKey &&
      event.key.toLowerCase() === "z" &&
      removedColumns?.after === rich.innerHTML &&
      undoColumnRemoval()
    ) {
      event.preventDefault();
      return;
    }
    const selected = window.getSelection()!,
      cell = parallelCell(selected?.anchorNode);
    if (
      event.key === "Delete" &&
      !event.isComposing &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      unwrapFormattingLine(selected)
    ) {
      event.preventDefault();
      return;
    }
    if (
      cell &&
      selected?.anchorNode &&
      selected.isCollapsed &&
      ["Backspace", "Delete"].includes(event.key)
    ) {
      const edge = selected.getRangeAt(0).cloneRange();
      edge.selectNodeContents(cell);
      if (event.key === "Backspace")
        edge.setEnd(selected.anchorNode, selected.anchorOffset);
      else edge.setStart(selected.anchorNode, selected.anchorOffset);
      if (!edge.toString()) {
        event.preventDefault();
        return;
      }
    }
    if (
      event.key === "Tab" &&
      !event.defaultPrevented &&
      !event.isComposing &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      if (indentListSelection(selected, event.shiftKey)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
    }
    if (cell && !event.isComposing && ["Enter", "Tab"].includes(event.key)) {
      event.preventDefault();
      const row = cell.parentElement!;
      let target = event.shiftKey
        ? cell.previousElementSibling
        : cell.nextElementSibling;
      if (!target) {
        target = event.shiftKey
          ? row.previousElementSibling
          : row.nextElementSibling;
        if (!target) {
          target = document.createElement("p");
          target.append(document.createElement("br"));
          event.shiftKey ? row.before(target) : row.after(target);
        }
      }
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(true);
      selected.removeAllRanges();
      selected.addRange(range);
      sync();
      selection();
      return;
    }
    if (event.key === "Enter" && !event.isComposing) {
      const active = window.getSelection()!;
      const heading = (
        active.anchorNode instanceof HTMLElement
          ? active.anchorNode
          : active.anchorNode?.parentElement
      )?.closest("h1,h2,h3,h4,h5,h6");
      if (!event.shiftKey && heading && rich.contains(heading)) {
        event.preventDefault();
        const before = rich.innerHTML,
          beforeMarkdown = source.value,
          beforePoint = formatCaret();
        document.execCommand("insertParagraph", false);
        document.execCommand("formatBlock", false, "p");
        const next = (
          active.anchorNode instanceof HTMLElement
            ? active.anchorNode
            : active.anchorNode?.parentElement
        )?.closest("p");
        next
          ?.querySelectorAll("[data-heading-fold]")
          .forEach((button) => button.remove());
        sync();
        selection();
        recordFormatChange(before, beforePoint, beforeMarkdown);
        return;
      }
      let block =
        active.anchorNode instanceof HTMLElement
          ? active.anchorNode
          : active.anchorNode?.parentElement;
      const quote = block?.closest("blockquote"),
        listItem = block?.closest("li");
      block = block?.closest<HTMLElement>("p,div,li,blockquote") ?? null;
      if (
        active.anchorNode &&
        block &&
        active.isCollapsed &&
        quote &&
        rich.contains(quote) &&
        !listItem
      ) {
        // Use native editing transactions so Enter and quote exit participate
        // in browser undo. Keep the fallback for engines without these commands.
        event.preventDefault();
        const empty = !event.shiftKey && block && !block.textContent.trim();
        if (
          document.execCommand?.(empty ? "outdent" : "insertParagraph", false)
        ) {
          const node =
            active.anchorNode instanceof HTMLElement
              ? active.anchorNode
              : active.anchorNode?.parentElement;
          const next = node?.closest<HTMLElement>("p,div");
          if (!empty && next && quote.contains(next))
            next.dataset.quoteLine = "true";
          sync();
          selection();
          return;
        }
        // Continue quote paragraphs normally; an empty paragraph exits the quote.
        if (!event.shiftKey && block && !block.textContent.trim()) {
          event.preventDefault();
          const next = document.createElement("p");
          next.dir = "auto";
          next.append(document.createElement("br"));
          const tail = quote.cloneNode(false) as HTMLElement;
          if (block !== quote)
            while (block.nextSibling) tail.append(block.nextSibling);
          quote.after(next);
          if (tail.childNodes.length) next.after(tail);
          block.remove();
          if (!quote.textContent.trim()) quote.remove();
          const caret = document.createRange();
          caret.selectNodeContents(next);
          caret.collapse(true);
          active.removeAllRanges();
          active.addRange(caret);
          sync();
          selection();
          return;
        }
        event.preventDefault();
        const anchor = active.anchorNode,
          offset = active.anchorOffset;
        if (block === quote) {
          const paragraph = document.createElement("p");
          paragraph.dir = "auto";
          paragraph.append(...quote.childNodes);
          quote.append(paragraph);
          block = paragraph;
        }
        const remainder = document.createRange();
        remainder.selectNodeContents(block);
        remainder.setStart(anchor === quote ? block : anchor, offset);
        const next = document.createElement("p");
        next.dir = "auto";
        next.dataset.quoteLine = "true";
        next.append(remainder.extractContents());
        if (!next.textContent && !next.querySelector("br"))
          next.append(document.createElement("br"));
        if (!block.textContent && !block.querySelector("br"))
          block.append(document.createElement("br"));
        block.after(next);
        const caret = document.createRange();
        caret.selectNodeContents(next);
        caret.collapse(true);
        active.removeAllRanges();
        active.addRange(caret);
        sync();
        selection();
        return;
      }
      if (
        !event.shiftKey &&
        active.isCollapsed &&
        !listItem &&
        !quote &&
        block &&
        rich.contains(block) &&
        /^[ \t]*(?:quran:(?:\d{1,3}|[a-z][a-z0-9_-]*):\d{1,3}(?:-\d{1,3})?|[a-z][a-z0-9_-]*:\d+[a-z]?)[ \t]*$/i.test(
          block.textContent,
        )
      ) {
        event.preventDefault();
        selection();
        toSource();
        source.focus();
        source.setRangeText(
          "\n",
          source.selectionStart,
          source.selectionEnd,
          "end",
        );
        source.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertParagraph",
            data: "\n",
          }),
        );
        const caret = source.selectionStart;
        toFormatted();
        if (caret === source.value.length) {
          const next = document.createElement("p");
          next.append(document.createElement("br"));
          rich.append(next);
          rich.focus({ preventScroll: true });
          const range = document.createRange();
          range.selectNodeContents(next);
          range.collapse(true);
          const selected = window.getSelection()!;
          selected.removeAllRanges();
          selected.addRange(range);
          selection();
        } else restoreSourceSelection(caret, caret);
        return;
      }
    }
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.isComposing
    ) {
      const key = /^[a-z]$/i.test(event.key)
        ? event.key.toLowerCase()
        : event.code.replace(/^Key/, "").toLowerCase();
      const command = event.shiftKey
        ? { h: "highlight", x: "strikeThrough" }[key]
        : { b: "bold", i: "italic", u: "underline" }[key];
      if (command) {
        event.preventDefault();
        selection();
        formatAction(command);
      }
    }
    if (event.key === "Escape") event.stopPropagation();
  });
  source.addEventListener("keydown", (event) => {
    if (
      mode !== "source" ||
      !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
    )
      return;
    const position =
      source.selectionDirection === "backward"
        ? source.selectionStart
        : source.selectionEnd;
    const start = position
        ? source.value.lastIndexOf("\n", position - 1) + 1
        : 0,
      end = source.value.indexOf("\n", position);
    const probe = document.createElement("bdi");
    probe.dir = "auto";
    probe.hidden = true;
    probe.textContent = source.value.slice(
      start,
      end < 0 ? source.value.length : end,
    );
    document.body.append(probe);
    source.dir = getComputedStyle(probe).direction;
    probe.remove();
  });
  source.addEventListener("keydown", (event) => {
    if (
      mode !== "source" ||
      event.defaultPrevented ||
      source.disabled ||
      source.readOnly ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.key !== "Enter"
    )
      return;
    const edit = shortcuts?.continueLine(
      source.value,
      source.selectionStart,
      source.selectionEnd,
    );
    if (!edit) return;
    event.preventDefault();
    event.stopPropagation();
    source.setSelectionRange(edit.start, edit.end);
    if (!document.execCommand?.("insertText", false, edit.text))
      source.setRangeText(edit.text, edit.start, edit.end, "end");
    source.setSelectionRange(edit.selectStart, edit.selectEnd);
    source.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // Every surface owns its raw-mode shortcuts, including standalone article
  // editors. Existing adapters safely skip events already handled here.
  {
    const installShortcuts = () =>
      shortcuts?.install(
        source,
        () => mode === "source",
        () => {},
      );
    if (shortcuts) installShortcuts();
    else
      document.addEventListener("DOMContentLoaded", installShortcuts, {
        once: true,
      });
  }
  source.addEventListener("input", () => {
    if (!syncing) hydrate();
    updateTextStyle();
  });
  source.form?.addEventListener("reset", () =>
    queueMicrotask(() => {
      mode = "rich";
      hydrate();
    }),
  );
  source.form?.addEventListener(
    "submit",
    (event) => {
      sync();
      if (
        (required && !source.value.trim()) ||
        (source.maxLength > 0 && source.value.length > source.maxLength)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        rich.setAttribute("aria-invalid", "true");
        source.focus();
      }
    },
    true,
  );
  new MutationObserver(hydrate).observe(source, {
    attributes: true,
    attributeFilter: ["disabled", "readonly"],
  });
  // One document listener serves every mounted editor, including feed replies.
  if (isArticle && source.id !== "notebook-editor") {
    const layout = document.createElement("div");
    layout.className = "community-editing-layout";
    const outline = document.createElement("nav");
    outline.className = "community-editing-outline";
    outline.setAttribute("aria-label", "Article heading outline");
    const title = document.createElement("strong");
    title.textContent = "In this article";
    const list = document.createElement("ol");
    outline.append(title, list);
    rich.before(layout);
    layout.append(rich, outline);
    let frame = 0;
    const rebuild = () => {
      frame = 0;
      layout.hidden = rich.hidden;
      const headings = [...rich.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(
        (h) =>
          h.textContent.trim() &&
          !h.closest(
            ".footnotes,.community-edit-parallel-cell + .community-edit-parallel-cell",
          ),
      );
      outline.hidden = !headings.length;
      layout.classList.toggle("has-outline", !!headings.length);
      const base = Math.min(...headings.map((h) => Number(h.tagName[1])));
      list.replaceChildren(
        ...headings.map((heading) => {
          const item = document.createElement("li"),
            button = document.createElement("button");
          button.type = "button";
          button.dir = "auto";
          button.textContent = heading.textContent.trim();
          button.style.setProperty(
            "--outline-depth",
            String(Number(heading.tagName[1]) - base),
          );
          button.addEventListener("click", () => {
            heading.scrollIntoView({ block: "center" });
            rich.focus({ preventScroll: true });
            const range = document.createRange();
            range.selectNodeContents(heading);
            range.collapse(true);
            const selected = window.getSelection()!;
            selected.removeAllRanges();
            selected.addRange(range);
            selection();
          });
          item.append(button);
          return item;
        }),
      );
    };
    new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(rebuild);
    }).observe(rich, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });
    rebuild();
  }
  function sourceSelection() {
    const selected = window.getSelection()!;
    if (
      mode !== "rich" ||
      !selected?.rangeCount ||
      !rich.contains(selected.anchorNode) ||
      !rich.contains(selected.focusNode)
    )
      return [source.selectionStart, source.selectionEnd];
    const range = selected.getRangeAt(0);
    return [
      caretOffset(source, rich, null, undefined, {
        node: range.startContainer,
        offset: range.startOffset,
      }),
      caretOffset(source, rich, null, undefined, {
        node: range.endContainer,
        offset: range.endOffset,
      }),
    ];
  }
  function restoreSourceSelection(start: number, end: number) {
    if (mode !== "rich") return;
    const first = caretOffset(source, rich, null, start),
      last = caretOffset(source, rich, null, end);
    if (!first || !last) return;
    const range = document.createRange();
    range.setStart(first.startContainer, first.startOffset);
    range.setEnd(last.startContainer, last.startOffset);
    rich.focus({ preventScroll: true });
    const selected = window.getSelection()!;
    selected.removeAllRanges();
    selected.addRange(range);
    selection();
  }
  const instance = {
    dispose() {
      instances.delete(source);
      toggle.remove();
      listeners.abort();
      observers.forEach((observer) => observer.disconnect());
    },
    selection,
    hydrate,
    toSource,
    toFormatted,
    shell,
    rich,
    sync,
    sourceSelection,
    restoreSourceSelection,
    format: formatAction,
    get mode() {
      return mode;
    },
  };
  instances.set(source, instance);
  hydrate();
  return instance;
}

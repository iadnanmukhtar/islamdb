import { HelpLink } from "./help-link";
import { For, Show } from "solid-js";
import { IconButton } from "./icon-button";
import { Icon } from "./icon";

// Leave horizontal gestures, browser zoom and scrolling at either end to the browser.
export function scrollFormatting(event: WheelEvent & { currentTarget: HTMLDivElement }) {
  if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return;
  const bar = event.currentTarget;
  const before = bar.scrollLeft;
  const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
    event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? bar.clientWidth : 1;
  bar.scrollLeft += event.deltaY * unit;
  if (bar.scrollLeft !== before) event.preventDefault();
}

export function MarkdownToolbar(p: {
  label: string;
  styleId?: string;
  editTools?: boolean;
  onWheel?: (event: WheelEvent & { currentTarget: HTMLDivElement }) => void;
  format: (command: string, value?: string) => void;
}) {
  return (
    <div class="community-writer-format" role="group" aria-label={p.label} on:wheel={p.onWheel}>
      <Show when={p.editTools}>
        <IconButton label="Copy" icon="copy" onMouseDown={e => e.preventDefault()} onClick={() => p.format("copy")} />
        <IconButton label="Paste" icon="clipboard" onMouseDown={e => e.preventDefault()} onClick={() => p.format("paste")} />
        <IconButton label="Find and replace" icon="search" aria-haspopup="dialog" onMouseDown={e => e.preventDefault()} onClick={() => p.format("find")} />
      </Show>
      <select
        id={p.styleId}
        aria-label="Text style"
        onChange={(e) => p.format("style", e.currentTarget.value)}
      >
        <option value="0">Normal</option>
        <For each={[1, 2, 3, 4, 5, 6]}>
          {(n) => <option value={n}>Heading {n}</option>}
        </For>
        <option value="subtext">Subtext</option>
      </select>
      <For
        each={[
          ["bold", "Bold", "type-bold"],
          ["italic", "Italic", "type-italic"],
          ["propheticSpeech", "Prophetic speech", "ﷺ"],
          ["underline", "Underline", "type-underline"],
          ["strikeThrough", "Strikethrough", "type-strikethrough"],
          ["subscript", "Subscript", "x₂"],
          ["superscript", "Superscript", "x²"],
          ["highlight", "Highlight", "brush"],
          ["center", "Align center", "text-center"],
          ["insertOrderedList", "Numbered list", "list-ol"],
          ["insertUnorderedList", "Bullet list", "list-ul"],
          ["formatBlock", "Quotation", "quote"],
          ["divider", "Insert divider", "hr"],
          ["footnote", "Insert footnote", "A¹"],
          ["link", "Insert link", "link-45deg"],
          ["wiki", "Internal note link", "journal-bookmark"],
          ...(p.editTools ? [
            ["uploadImage", "Upload image", "image"],
            ["uploadFile", "Attach file", "file-earmark-text"],
          ] : []),
          ["removeFormat", "Clear formatting", "eraser"],
          ["parallel", "Parallel English and Arabic text", "a|ج"],
        ]}
      >
        {([command, label, icon]) => (
          <button
            type="button"
            aria-label={label}
            title={label}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              p.format(
                command,
                command === "formatBlock" ? "blockquote" : undefined,
              )
            }
          >
            {["ﷺ", "x₂", "x²", "A¹", "a|ج"].includes(icon) ? (
              icon
            ) : (
              <Icon name={icon} />
            )}
          </button>
        )}
      </For>
      <HelpLink guide="markdown" label="Markdown help" />
    </div>
  );
}

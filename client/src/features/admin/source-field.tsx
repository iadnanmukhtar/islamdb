import { For, Show, onMount } from "solid-js";
import { shortcuts } from "../community/share-formatting";

const formats = [
  ["type-bold", "Bold", "**"],
  ["type-italic", "Emphasis", "_"],
  ["quote", "Prophetic speech", "*"],
  ["link-45deg", "Link", "link"],
  ["journal-text", "Inline footnote", "note"],
];
export function SourceField(p: {
  field: string;
  groupLabel?: string;
  value: string;
  disabled: boolean;
  change: (text: string) => void;
}) {
  let area!: HTMLTextAreaElement;
  const english = () => p.field.endsWith("_en");
  const prose = () =>
    /^(body|intro|text|footnotes?|note)(?:_en)?$/.test(p.field);
  onMount(() =>
    shortcuts.install(
      area,
      () => prose() && !p.disabled,
      () => {},
    ),
  );
  function format(mark: string) {
    const { value, selectionStart: start, selectionEnd: end } = area;
    let edit = shortcuts.replacement(value, start, end, mark);
    if (mark === "link" || mark === "note") {
      const selected = value.slice(start, end);
      const text =
        mark === "link"
          ? "[" + selected + "](https://)"
          : "^[" + selected + "]";
      edit = {
        start,
        end,
        text,
        selectStart: start + (mark === "link" ? selected.length + 3 : 2),
        selectEnd: start + text.length - 1,
      };
    }
    if (!edit) return;
    area.focus({preventScroll:true});
    area.setSelectionRange(edit.start, edit.end);
    if (!document.execCommand("insertText", false, edit.text))
      area.setRangeText(edit.text, edit.start, edit.end, "end");
    area.setSelectionRange(edit.selectStart, edit.selectEnd);
    p.change(area.value);
  }
  return (
    <span class="content-editor-field">
      <span class="content-editor-bar">
        <span>{english() ? "English" : "Arabic"}</span>
        <Show when={prose()}>
          <span class="content-editor-format">
            <For each={formats}>
              {([icon, label, mark]) => (
                <button
                  class="content-editor-trigger"
                  type="button"
                  title={label}
                  aria-label={label}
                  disabled={p.disabled}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => format(mark)}
                >
                  <i class={"bi bi-" + icon} />
                </button>
              )}
            </For>
          </span>
        </Show>
      </span>
      <textarea
        ref={area}
        aria-label={[english() ? "English" : "Arabic", p.groupLabel?.toLowerCase()].filter(Boolean).join(" ")}
        lang={english() ? "en" : "ar"}
        dir={english() ? "ltr" : "rtl"}
        value={p.value}
        disabled={p.disabled}
        onInput={(e) => p.change(e.currentTarget.value)}
      />
    </span>
  );
}

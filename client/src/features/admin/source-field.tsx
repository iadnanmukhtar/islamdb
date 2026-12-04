import { PublishingMarkdown, type MarkdownControls } from "../../shared/publishing-markdown";
import { For, Show } from "solid-js";

const formats = [
  ["type-bold", "Bold", "bold"],
  ["type-italic", "Emphasis", "italic"],
  ["quote", "Prophetic speech", "propheticSpeech"],
  ["link-45deg", "Link", "sourceLink"],
  ["journal-text", "Inline footnote", "inlineFootnote"],
];
export function SourceField(p: {
  field: string;
  groupLabel?: string;
  value: string;
  disabled: boolean;
  change: (text: string) => void;
}) {
  let editor: MarkdownControls | undefined;
  const label = () => [english() ? "English" : "Arabic", p.groupLabel?.toLowerCase()].filter(Boolean).join(" ");
  const english = () => p.field.endsWith("_en");
  const prose = () =>
    /^(body|intro|text|footnotes?|note)(?:_en)?$/.test(p.field);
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
                  onClick={() => editor?.format(mark)}
                >
                  <i class={"bi bi-" + icon} />
                </button>
              )}
            </For>
          </span>
        </Show>
      </span>
        <PublishingMarkdown plainText={!prose()} label={label()} value={p.value} change={p.change} disabled={p.disabled}
          lang={english() ? "en" : "ar"} dir={english() ? "ltr" : "rtl"} controls={controls => editor = controls} />
    </span>
  );
}

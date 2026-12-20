import "./qiraat-note.css";
import { Show, type ParentProps } from "solid-js";
import { Markdown } from "../../shared/text";
import { InlineText } from "../admin/inline-text";

export function QiraatNote(p: ParentProps<{ id: string; label: string; markdown?: string }>) {
  return (
    <InlineText block explicitSave kind="qiraat" id={p.id} field="note" label={p.label}>
      <Show when={p.markdown} fallback={p.children}>
        <Markdown text={p.markdown} arabic preserveLines />
      </Show>
    </InlineText>
  );
}

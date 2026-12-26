import { Show } from "solid-js";
import type { Row } from "../../shared/data";
import { Markdown } from "../../shared/text";
import { InlineText } from "../admin/inline-text";

export function BookDescription(p: { book: Row; editableWhenEmpty?: boolean }) {
  return (
    <Show when={p.editableWhenEmpty || p.book.description}>
      <InlineText block kind="book" id={p.book.id} field="description" action="book.description" label="Edit description">
        <Markdown text={p.book.description}/>
      </InlineText>
    </Show>
  );
}

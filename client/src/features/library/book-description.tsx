import { For, Show } from "solid-js";
import type { Row } from "../../shared/data";
import { readerHref } from "../../shared/reader-link";
import { Markdown } from "../../shared/text";
import { InlineText } from "../admin/inline-text";
import { bookCredits } from "./content-sources";

export function BookDescription(p: { book: Row; editableWhenEmpty?: boolean }) {
  const credits = () => bookCredits.get(Number(p.book.id) || p.book.alias);
  return <>
    <Show when={p.editableWhenEmpty || p.book.description}>
      <InlineText block kind="book" id={p.book.id} field="description" action="book.description" label="Edit description">
        <Markdown text={p.book.description}/>
      </InlineText>
    </Show>
    <p class="book-credits">
      <For each={credits()} fallback="Digital source under review">{(credit, i) => <>
        {i() > 0 && " · "}<strong>{credit.material}</strong> from{" "}
        <Show when={credit.url} fallback={credit.name}>{url =>
          <a href={readerHref(url())}>{credit.name}</a>
        }</Show>
      </>}</For>
      {" · "}<a href={readerHref("/credits")}>All credits</a>
    </p>
  </>;
}

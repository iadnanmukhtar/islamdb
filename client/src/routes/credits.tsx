import { For, Show } from "solid-js";
import { HelpPage } from "../features/help/help-page";
import { sourceSections } from "../features/library/content-sources";
import { readerHref } from "../shared/reader-link";
import { Markdown } from "../shared/text";
import "../features/library/credits.css";

const page = {
  title: "Sources and credits",
  path: "/credits",
  description: "We thank the scholars, translators and digital libraries whose work makes this collection possible.",
};

export default function Credits() {
  return <HelpPage page={page} topics={sourceSections}>
    <For each={sourceSections}>{section => <section class="credit-section">
      <h2 id={section.id}>{section.name}</h2>
      <For each={section.contributors}>{source => <div class="credit-entry">
        <h3><Show when={source.url} fallback={source.name}>{url =>
          <a href={readerHref(url())}>{source.name}</a>
        }</Show></h3>
        <Markdown text={source.description}/>
      </div>}</For>
    </section>}</For>
  </HelpPage>;
}

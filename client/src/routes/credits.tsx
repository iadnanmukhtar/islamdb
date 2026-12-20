import { For } from "solid-js";
import { HelpPage } from "../features/help/help-page";
import { sourceSections } from "../features/library/credit-sections";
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
      <For each={section.entries}>{entry => <div class="credit-entry">
        <h3 id={entry.id}>{entry.title}</h3>
        <Markdown text={entry.description}/>
      </div>}</For>
    </section>}</For>
  </HelpPage>;
}

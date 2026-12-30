import { For, Show, onMount } from "solid-js";
import { HelpPage, htmlTopics } from "../../features/help/help-page";
import shortcuts from "../../features/help/markdown-shortcuts.html?raw";
import { formatTopics } from "../../features/help/markdown-examples";
import { renderNoteFragment } from "../../features/notebook/note-renderer";
import { renderNoteDiagrams } from "../../features/notebook/note-diagrams";
import { imageDimensions } from "../../../../shared/notebook-media";
import "../../features/help/markdown-examples.css";

const topics = formatTopics.map(topic => ({
  ...topic, id: topic.name.toLowerCase().replace(/[^a-z]+/g, "-"),
}));
const publishing = { id: "community-publishing", name: "Publishing in Community" };

function ExamplePreview(p: { source: string; prefix: string; notebookPreview?: boolean }) {
  let root!: HTMLDivElement;
  function markup() {
    return renderNoteFragment(p.source, p.notebookPreview)
      .replace(/\b(id="|href="#)([^"]+)"/g, (_, attr, id) => attr + p.prefix + id + '"')
      .replace(/<h([1-6])\b/g, '<div data-example-heading="$1"').replace(/<\/h[1-6]>/g, "</div>");
  }
  onMount(() => {
    // The browser renderer resolves contents links and Arabic runs in HTML blocks.
    root.innerHTML = markup();
    for (const img of root.querySelectorAll("img")) {
      const { alt, width, height } = imageDimensions(img.alt);
      img.alt = alt;
      if (width) img.style.width = width;
      if (height) img.style.height = height.replace(/%$/, "vh");
    }
    void renderNoteDiagrams(root);
  });
  return <div ref={root} class="notebook-format-preview notebook-markdown community-reading-body" dir="auto"
    onClick={event => {
      const link = (event.target as Element).closest("a");
      if (link && !link.getAttribute("href")?.startsWith("#")) event.preventDefault();
    }} innerHTML={markup()}/>;
}

export default function MarkdownGuide() {
  return <HelpPage guide="markdown" topics={[...topics, ...htmlTopics(shortcuts), publishing]}>
    <p><a href="/help/notebook/sampler">Try these examples in the interactive Notebook Sampler</a> without signing in.</p>
    <For each={topics}>{topic => <section>
      <h2 id={topic.id}>{topic.name}</h2>
      <For each={topic.examples}>{(example, index) => <article class="notebook-format-example">
        <h3>{example.name}</h3>
        <div class="notebook-format-pair">
          <div class="notebook-format-source"><span>What to type</span><pre dir="ltr"><code>{example.source}</code></pre></div>
          <div class="notebook-format-result"><span>How it appears</span>
            <ExamplePreview source={example.source} notebookPreview={example.notebookPreview} prefix={topic.id + "-" + index() + "-"} />
          </div>
        </div>
        <Show when={example.hint}><p>{example.hint}</p></Show>
      </article>}</For>
    </section>}</For>
    <div innerHTML={shortcuts} />
    <section><h2 id={publishing.id}>{publishing.name}</h2>
      <p>In an article, place <code>@[toc]</code> on its own line with blank lines around it to link to your headings. Put a webpage or supported video URL in its own paragraph for a preview. Use the Image, Link, and Video controls to insert media, or paste an image into the editor.</p>
      <p>Public posts and articles remove private notebook links and Drive destinations. See the <a href="/help/notebook">My Notebook guide</a> for private note links, files, and sharing.</p>
    </section>
  </HelpPage>;
}

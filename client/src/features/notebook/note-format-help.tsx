import { observeNoteDiagrams } from "./note-diagrams";
import { createSignal, createUniqueId, onCleanup, onMount, For, Show } from "solid-js";
import { Icon } from "../../shared/icon";
import { imageDimensions } from "../../../../shared/notebook-media";
import { renderNoteFragment } from "./note-renderer";
import MarkdownIt from "markdown-it";
import { installHistoryVideoPreview } from "../reader/history-video-preview";
import { html } from "../../shared/text";
import { formatTopics, type FormatExample } from "./note-format-examples";
import notebookHelp from "./notebook-help.html?raw";
import "./note-format-help.css";

const videoMarkdown = new MarkdownIt().use(installHistoryVideoPreview);

function exampleHtml(example: FormatExample, prefix: string) {
  const template = document.createElement("template");
  template.innerHTML = example.video
    ? html(videoMarkdown.render(example.source, {history:true}), true)
    : renderNoteFragment(example.source);
  const root = template.content;
  for (const el of root.querySelectorAll("[id]")) el.id = prefix + el.id;
  for (const a of root.querySelectorAll("a[href^='#']")) {
    a.setAttribute("href", "#" + prefix + a.getAttribute("href")!.slice(1));
  }
  for (const img of root.querySelectorAll("img")) {
    const {alt,width,height} = imageDimensions(img.alt);
    if (width) img.style.width = width;
    if (height) img.style.height = height.replace(/%$/, "vh");
    img.alt = alt;
  }
  return template.innerHTML;
}

export default function NoteFormatHelp() {
  const [topic, setTopic] = createSignal(0);
  const sections = [...formatTopics, { name:"Using your notebook", icon:"journal-bookmark", examples:[] }];
  const prefix = createUniqueId();
  let content!: HTMLElement;
  onMount(() => onCleanup(observeNoteDiagrams(content)));
  function select(index: number) {
    setTopic(index);
    content.scrollTop = 0;
  }
  return <div class="notebook-format-guide">
    <nav class="notebook-format-index" aria-label="Help topics">
      <For each={sections}>{(section, i) =>
        <button type="button" aria-current={i() === topic() ? "true" : undefined} onClick={() => select(i())}>
          <Icon name={section.icon}/><span>{section.name}</span>
        </button>
      }</For>
    </nav>
    <label class="notebook-format-picker">Topic
      <select value={topic()} onChange={e => select(Number(e.currentTarget.value))}>
        <For each={sections}>{(section,i) => <option value={i()}>{section.name}</option>}</For>
      </select>
    </label>
    <section ref={content} class="notebook-format-content" tabindex="0" aria-label={sections[topic()].name}>
      <h3>{sections[topic()].name}</h3>
      <Show when={topic() < formatTopics.length} fallback={<div class="notebook-usage-guide" innerHTML={notebookHelp}/>}>
        <For each={sections[topic()].examples}>{(example,i) =>
          <article class="notebook-format-example">
            <h4>{example.name}</h4>
            <div class="notebook-format-pair">
              <div class="notebook-format-source"><span>Markdown</span><pre dir="ltr"><code>{example.source}</code></pre></div>
              <div class="notebook-format-result"><span>Preview</span>
                <div class="notebook-format-preview notebook-markdown community-reading-body" dir="auto"
                  onClick={e => {
                    const link = (e.target as Element).closest("a");
                    if (!link) return;
                    e.preventDefault();
                    const target = link.getAttribute("href");
                    if (target?.startsWith("#")) document.getElementById(target.slice(1))?.scrollIntoView({block:"nearest"});
                  }}
                  innerHTML={exampleHtml(example, prefix + "-" + topic() + "-" + i() + "-")} />
              </div>
            </div>
            <Show when={example.hint}><p>{example.hint}</p></Show>
          </article>
        }</For>
      </Show>
    </section>
  </div>;
}

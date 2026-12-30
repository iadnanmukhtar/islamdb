import { useLocation } from "@solidjs/router";
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show, Suspense } from "solid-js";
import type { EditorView } from "@codemirror/view";
import { studySampler as original } from "../../../features/help/study-sampler";
import { promptGoogleSignIn, signedInUser } from "../../../features/account/google-sign-in";
import { HelpPage } from "../../../features/help/help-page";
import { LiveMarkdownEditor, type MarkdownControls } from "../../../features/markdown-editor/editor";
import { downloadFile } from "../../../features/notebook/markdown-files";
import { LinkedText } from "../../../features/notebook/note-renderer";
import { observeNoteDiagrams } from "../../../features/notebook/note-diagrams";
import { MarkdownToolbar, scrollFormatting } from "../../../shared/markdown-toolbar";
import { Icon } from "../../../shared/icon";
import "../../../features/help/sampler.css";

const topics = Array.from(original.matchAll(/^#{1,2} (.+)$/gm), ([heading, label], index) => ({
  heading: index ? heading : "", name: label.replace(/ \{#.*\}$/, ""),
  id: index === 0 ? "start" : label.match(/\{#(.+)\}/)?.[1] ?? label.toLowerCase().replace(/[^a-z]+/g, "-"),
}));
const examples = ["Reading list", "Quran study", "Hadith reflections", ...topics.map(t => t.name)];
async function searchExamples(q: string) {
  return { notes: examples.filter(title => title.toLowerCase().includes(q.toLowerCase())).map(title => ({title})) };
}

function NotebookAction() {
  return <Show when={signedInUser()} fallback={
    <button type="button" class="ux-primary-action" aria-haspopup="dialog" onClick={promptGoogleSignIn}>
      Sign in and start taking notes <Icon name="arrow-right" />
    </button>
  }>
    <a class="ux-primary-action" href="/notebook">Open My Notebook <Icon name="arrow-right" /></a>
  </Show>;
}

export default function Sampler() {
  const location = useLocation();
  const [body, change] = createSignal(original);
  const [mounted, mount] = createSignal(false);
  const [preview, showPreview] = createSignal(false);
  const [expanded, expand] = createSignal(false);
  const [message, report] = createSignal("");
  const [view, setView] = createSignal<EditorView>();
  const [active, select] = createSignal(topics[0]);
  let paper!: HTMLDivElement, controls: MarkdownControls | undefined;

  const wikiHelp = () => report("Note links use sample titles in this demo. Open My Notebook to link your own notes.");
  const positions = createMemo(() => {
    const lines = body().split("\n");
    return topics.map(t => t.heading ? lines.indexOf(t.heading) : 0);
  });
  const previewHeadings = () => Array.from(paper.querySelectorAll(".notebook-note-preview :is([data-note-heading-level='1'],[data-note-heading-level='2'])"));
  const toolbarHeight = () => paper.querySelector<HTMLElement>(".notebook-note-meta")?.offsetHeight ?? 0;
  function followScroll() {
    const editor = view();
    if (!editor) return;
    const top = paper.getBoundingClientRect().top + 16;
    let current = topics[0];
    if (preview()) {
      for (const h of previewHeadings()) {
        if (h.getBoundingClientRect().top > top) break;
        current = topics.find(t => t.name === h.textContent?.trim()) ?? current;
      }
    } else {
      const block = editor.lineBlockAtHeight(top + toolbarHeight() - editor.documentTop);
      const line = editor.state.doc.lineAt(block.from).number - 1;
      positions().forEach((start, i) => { if (start >= 0 && start <= line) current = topics[i]; });
    }
    select(current);
  }
  function jump(topic: typeof topics[number]) {
    select(topic);
    const offset = positions()[topics.indexOf(topic)];
    if (offset < 0) return report("This heading has changed. Reset the sampler to restore it.");
    report("");
    if (!offset) paper.scrollTop = 0;
    else if (preview()) {
      const target = previewHeadings().find(h => h.textContent?.trim() === topic.name);
      if (target) paper.scrollTop += target.getBoundingClientRect().top - paper.getBoundingClientRect().top - 8;
    } else {
      controls?.scrollToLine(offset + 1, toolbarHeight() + 10);
    }
  }
  createEffect(() => {
    const topic = topics.find(t => "#" + t.id === location.hash);
    if (view() && topic) {
      const frame = requestAnimationFrame(() => jump(topic));
      onCleanup(() => cancelAnimationFrame(frame));
    }
  });
  function togglePreview(value: boolean) {
    if (preview() === value) return;
    const topic = active();
    showPreview(value);
    requestAnimationFrame(() => jump(topic));
  }
  function reset() {
    if (body() !== original && !confirm("Discard your edits and restore the original sampler?")) return;
    change(original);
    jump(topics[0]);
    view()?.dispatch({selection: {anchor: 0}});
  }
  let runExample: ((command: string, line: number) => void) | undefined;
  function tryCommand(command: string) {
    showPreview(false);
    const topic = active();
    const line = positions()[topics.indexOf(topic)] + 1;
    if (!line) return jump(topic);
    jump(topic);
    runExample?.(command, line);
  }
  onMount(() => {
    mount(true);
    onCleanup(observeNoteDiagrams(paper));
    paper.addEventListener("scrollend", followScroll);
    onCleanup(() => paper.removeEventListener("scrollend", followScroll));
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector(":modal,:popover-open")) expand(false);
    };
    document.addEventListener("keydown", escape);
    onCleanup(() => document.removeEventListener("keydown", escape));
  });

  return <HelpPage guide="sampler" topics={topics} railTitle="In this sampler" activeTopic={active().id}
    onTopic={id => {
      // The router does not emit a change when revisiting the same fragment.
      if (location.hash === "#" + id) jump(topics.find(t => t.id === id)!);
    }}
    heading="Take notes on the Quran and Hadith"
    introduction="Prepare a halaqah or khutbah, compare scholarly sources, or keep a personal study journal on Hadith Unlocked.">
    <Show when={!mounted()}><p>Enable JavaScript to edit this sampler. You can read all the examples below.</p></Show>
    <Show when={mounted()}>
      <div class="sampler-invite">
        <NotebookAction />
        <Show when={!signedInUser()}><span>Or try the sampler below as a guest.</span></Show>
      </div>
    </Show>
    <div class="sampler" classList={{"sampler-expanded": expanded()}} data-note-theme="focus">
      <div class="sampler-tools" hidden={!view()}>
        <div role="group" aria-label="Note view">
          <button aria-pressed={!preview()} onClick={() => togglePreview(false)}>Edit</button>
          <button aria-pressed={preview()} onClick={() => togglePreview(true)}>Preview</button>
        </div>
        <button aria-label="Reset sampler" title="Reset sampler" onClick={reset}><Icon name="arrow-counterclockwise" /><span>Reset sampler</span></button>
        <button aria-label="Download Markdown" title="Download Markdown" onClick={() => downloadFile("Notebook Sampler.md", new Blob([body()], {type:"text/markdown"}))}><Icon name="download" /><span>Download</span></button>
        <button aria-label={expanded() ? "Exit fullscreen" : "Fullscreen"} onClick={() => expand(!expanded())}><Icon name={expanded() ? "fullscreen-exit" : "arrows-fullscreen"} /></button>
      </div>
      <div class="notebook-note-paper" ref={paper}>
        <Show when={mounted()}>
          <div hidden={preview()}>
            <div class="notebook-note-meta">
              <MarkdownToolbar editTools label="Note formatting" onWheel={scrollFormatting}
                format={(command, value) => controls?.format(command, value)} />
            </div>
            <div class="notebook-numbered-body">
              <Suspense>
                <LiveMarkdownEditor registerDemo={run => runExample = run} numbered autofocus={false} report={report} search={searchExamples}
                  openWiki={wikiHelp}
                  body={body()} change={change} ready={(editor, _, cm) => { controls = editor; setView(cm); }} />
              </Suspense>
            </div>
          </div>
        </Show>
        <Show when={!view() || preview()}>
          <div class="notebook-note-preview notebook-markdown" aria-label="Note preview" tabindex="0"
            onClick={e => {
              const link = (e.target as Element).closest("a");
              if (!link) return;
              if (link.hasAttribute("data-notebook-wiki")) {
                e.preventDefault();
                wikiHelp();
              } else if (!link.getAttribute("href")?.startsWith("#")) {
                link.target = "_blank";
                link.rel = "noopener";
              }
            }}>
            <LinkedText text={body()} />
          </div>
        </Show>
      </div>
      <Show when={message()}><div class="sampler-message" role="status">{message()}</div></Show>
      <div class="sampler-commands" hidden={!view()}>
        <span>Try a command</span>
        <For each={["/q patience", "/h intentions", "/table", "/help"]}>{command =>
          <button disabled={!view()} onClick={() => tryCommand(command)}>{command}</button>}
        </For>
      </div>
    </div>
    <p class="sampler-info" hidden={!view()}>Edits disappear when you leave. Download a Markdown copy to keep them.</p>
    <Show when={mounted()}>
      <div class="sampler-invite sampler-invite-card">
        <div>
          <strong>{signedInUser() ? "Continue in My Notebook" : "Ready to start your own notebook?"}</strong>
          <div>Save your class notes, khutbahs and reflections.</div>
        </div>
        <NotebookAction />
      </div>
    </Show>
    <section>
      <h2>What did you learn today?</h2>
      <p><a href="/notebook">Start a note on Hadith Unlocked</a> with an ayah, a hadith or a question from class. Keep your teacher’s explanation and your own reflections under separate headings so you can return to each one.</p>
      <p>Preparing to teach? Turn your research into a khutbah outline or a set of discussion questions for your next halaqah.</p>
      <p>See the <a href="/help/notebook">Notebook guide</a> and <a href="/help/markdown">Markdown guide</a> for more examples. The demo uses sample note titles and does not upload files.</p>
    </section>
  </HelpPage>;
}

import { createEffect, createSignal, onCleanup, onMount, Show, Suspense } from "solid-js";
import { LiveMarkdownEditor } from "../markdown-editor/editor";
import { downloadFile, readMarkdown, writeMarkdown, type MarkdownBrowser, type MarkdownDocument, type MarkdownSource } from "./markdown-files";
import "./markdown-file-dialog.css";

function SetupSteps() {
  const platform = navigator.userAgent;
  const browser = window as MarkdownBrowser;
  const available = !!browser.launchQueue?.setConsumer && !!browser.LaunchParams?.prototype &&
    "files" in browser.LaunchParams.prototype;
  if (!available) return <p>This browser can’t register Notebook as a file handler. Try installing Notebook in desktop Chrome or Edge, or open a file below.</p>;
  const installed = matchMedia("(display-mode: standalone)").matches;
  const install = installed
    ? <li>Find a <b>.md</b> file on your computer.</li>
    : <li><a href="/help/notebook#install-notebook" target="_blank" rel="noopener">Install Notebook</a> using Chrome or Edge.</li>;
  if (/Macintosh/.test(platform)) return <>
    <p>Make Notebook your default Markdown editor on this Mac.</p>
    <ol>{install}
      <li>In Finder, select a <b>.md</b> file and choose <b>Get Info</b>.</li>
      <li>Under <b>Open with</b>, choose <b>Notebook</b>, then <b>Change All…</b> and confirm.</li>
    </ol>
  </>;
  if (/Windows/.test(platform)) return <>
    <p>Make Notebook your default Markdown editor in Windows.</p>
    <ol>{install}
      <li>Open <b>Settings → Apps → Default apps</b> and search for <b>.md</b>.</li>
      <li>Select the current app, choose <b>Notebook</b> and confirm.</li>
    </ol>
  </>;
  return <>
    <p>Choose Notebook as your Markdown editor if your system offers it.</p>
    <ol>{install}
      <li>In your file manager, select a <b>.md</b> file and choose <b>Open with</b>.</li>
      <li>Select <b>Notebook</b>. Choose the default app option if available.</li>
    </ol>
  </>;
}

export function MarkdownFiles(p: {guide: boolean; dismiss: () => void; ready: boolean; theme: string; textSize: number}) {
  const [queue, setQueue] = createSignal<MarkdownSource[]>([]);
  function enqueue(files: MarkdownSource[]) {
    if (!files.length) return;
    p.dismiss();
    setQueue(previous => [...previous, ...files]);
  }
  onMount(() => {
    const queue = (window as MarkdownBrowser).launchQueue;
    queue?.setConsumer(launch => enqueue(launch.files || []));
    onCleanup(() => queue?.setConsumer(() => {}));
  });
  return <Show when={p.ready}>
    <Show when={queue()[0]} keyed fallback={
      <Show when={p.guide}><FileSetup open={enqueue} close={p.dismiss} /></Show>
    }>{source => <LocalEditor source={source} theme={p.theme} textSize={p.textSize} close={() => setQueue(q => q.slice(1))} />}</Show>
  </Show>;
}

function FileSetup(p: {open: (files: MarkdownSource[]) => void; close: () => void}) {
  let dialog!: HTMLDialogElement, input!: HTMLInputElement;
  const [error, setError] = createSignal("");
  onMount(() => dialog.showModal());
  async function pick() {
    const browser = window as MarkdownBrowser;
    if (!browser.showOpenFilePicker) return input.click();
    try {
      const files = await browser.showOpenFilePicker({types:[{description:"Markdown", accept:{"text/markdown":[".md"]}}]});
      if (dialog.isConnected) p.open(files);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setError("Couldn’t open the file picker. Try again or check your browser permissions.");
    }
  }
  return <dialog ref={dialog} class="markdown-file-setup ux-system" aria-labelledby="md-setup-title"
    onCancel={e => { e.preventDefault(); p.close(); }}>
    <img src="/static/img/notebook.svg" width="40" alt="" />
    <h2 id="md-setup-title">Open .md files in Notebook</h2>
    <SetupSteps />
    <aside>Files stay on your device. {("showOpenFilePicker" in window)
      ? "Save file updates the original." : "Download a copy to keep your edits."} Nothing is added to Google Drive.</aside>
    <Show when={error()}><p role="alert">{error()}</p></Show>
    <input ref={input} type="file" hidden accept=".md" onChange={e => p.open(Array.from(e.currentTarget.files || []))} />
    <footer>
      <button class="ux-secondary-action" onClick={p.close}>Done</button>
      <button class="ux-primary-action" onClick={pick}>Open .md file</button>
    </footer>
  </dialog>;
}

function LocalEditor(p: {source: MarkdownSource; theme: string; textSize: number; close: () => void}) {
  let dialog!: HTMLDialogElement, paper!: HTMLElement;
  const [doc, setDoc] = createSignal<MarkdownDocument>();
  const [text, setText] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [message, report] = createSignal("Opening file…");
  const [fallback, setFallback] = createSignal(p.source instanceof File);
  const dirty = () => !!doc() && doc()!.original !== text();
  onMount(async () => {
    dialog.showModal();
    try {
      const file = await readMarkdown(p.source);
      if (!dialog.isConnected) return;
      setText(file.original);
      setDoc(file);
      report("");
    } catch (e) { report((e as Error).message); }
  });
  createEffect(() => {
    if (!dirty() && !busy()) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    onCleanup(() => window.removeEventListener("beforeunload", warn));
  });
  function close() {
    if (!busy() && (!dirty() || confirm("Discard unsaved changes to " + p.source.name + "?"))) p.close();
  }
  async function save() {
    const file = doc(), snapshot = text();
    if (!file || busy()) return;
    if (fallback()) {
      downloadFile(file.name, new Blob([snapshot], {type:"text/markdown;charset=utf-8"}));
      report("Copy requested. The original file is unchanged.");
      return;
    }
    if (!dirty()) return;
    setBusy(true);
    report("Saving file…");
    try {
      await writeMarkdown(file, snapshot);
      setDoc({...file, original:snapshot});
      report(snapshot === text() ? "File saved." : "");
    } catch (e) {
      setFallback(true);
      report(e instanceof DOMException ? "Couldn’t write to this file. Download a copy to keep your changes." : (e as Error).message);
    } finally { setBusy(false); }
  }
  return <dialog ref={dialog} class="notebook-note-dialog markdown-local-file ux-system" data-note-theme={p.theme}
    aria-label="Local Markdown file" onCancel={e => { e.preventDefault(); close(); }}
    onKeyDown={e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      }
    }}>
    <header>
      <img src="/static/img/notebook.svg" width="29" alt="" />
      <strong dir="auto">{p.source.name}</strong>
      <small>Local file · Not synced to Drive</small>
      <button class="ux-secondary-action" disabled={busy()} onClick={close}>Close</button>
      <button class="ux-primary-action" disabled={!doc() || busy() || (!fallback() && !dirty())}
        onClick={save}>{fallback() ? "Download copy" : "Save file"}</button>
    </header>
    <section ref={paper} class="notebook-note-paper" style={{"--notebook-scale":String(p.textSize / 100)}}>
      <Show when={doc()}><Suspense>
        <LiveMarkdownEditor localFile label="Local Markdown text" body={text()} paper={paper}
          report={report} change={value => { setText(value); report(""); }} ready={() => {}} />
      </Suspense></Show>
    </section>
    <span role="status" class="notebook-save-status">{message() || (dirty() ? "Unsaved changes" : "")}</span>
  </dialog>;
}

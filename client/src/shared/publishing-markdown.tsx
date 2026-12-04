import { createSignal, Show, Suspense } from "solid-js";

import { LiveMarkdownEditor, type MarkdownControls } from "../features/markdown-editor/editor";
import { Icon } from "./icon";
export type { MarkdownControls } from "../features/markdown-editor/editor";

export function PublishingMarkdown(p: {
  value: string; change: (value: string) => void; label: string;
  id?: string; placeholder?: string; lang?: string; dir?: string;
  plainText?: boolean; disabled?: boolean; maxLength?: number; autofocus?: boolean;
  controls?: (controls?: MarkdownControls) => void;
  inputRef?: (element: HTMLElement) => void;
  imageUpload?: (file: File) => Promise<string>;
}) {
  const [source, setSource] = createSignal(false);
  const [status, setStatus] = createSignal("");
  let input: HTMLElement | undefined;
  return <div class="publishing-markdown">
    <Suspense>
      <LiveMarkdownEditor publishing body={p.value} change={p.change} label={p.label}
        placeholder={p.placeholder ?? ""} id={p.id} lang={p.lang} dir={p.dir}
        disabled={p.disabled} maxLength={p.maxLength} autofocus={p.autofocus}
        upload={p.imageUpload && (async file => ({url: await p.imageUpload!(file), image: true}))} plainText={p.plainText} sourceMode={p.plainText || source()} report={setStatus}
        ready={(controls, root) => {
          p.controls?.(controls);
          input = root?.querySelector<HTMLElement>(".cm-content") ?? undefined;
          if (input) p.inputRef?.(input);
        }} />
    </Suspense>
    <Show when={!p.plainText}><button type="button" class="ux-text-action markdown-mode-button" disabled={p.disabled}
      aria-label={source() ? "Switch to formatted editing" : "Switch to Markdown editing"}
      onClick={() => { setSource(!source()); input?.focus(); }}>
      <Icon name={source() ? "eye" : "code-slash"} />
      {source() ? "Live preview" : "Markdown source"}
    </button></Show>
    <Show when={status()}><small role="status">{status()}</small></Show>
  </div>;
}

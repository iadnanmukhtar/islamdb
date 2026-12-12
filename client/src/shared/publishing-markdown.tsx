import { createSignal, Show, Suspense } from "solid-js";

import { LiveMarkdownEditor, type MarkdownControls } from "../features/markdown-editor/editor";
export type { MarkdownControls } from "../features/markdown-editor/editor";

export function PublishingMarkdown(p: {
  value: string; change: (value: string) => void; label: string;
  id?: string; placeholder?: string; lang?: string; dir?: string;
  numbered?: boolean; plainText?: boolean; disabled?: boolean; maxLength?: number; autofocus?: boolean;
  controls?: (controls?: MarkdownControls) => void;
  inputRef?: (element: HTMLElement) => void;
  imageUpload?: (file: File) => Promise<string>;
}) {
  const [status, setStatus] = createSignal("");
  return <div class="publishing-markdown">
    <Suspense>
      <LiveMarkdownEditor publishing numbered={p.numbered} body={p.value} change={p.change} label={p.label}
        placeholder={p.placeholder ?? ""} id={p.id} lang={p.lang} dir={p.dir}
        disabled={p.disabled} maxLength={p.maxLength} autofocus={p.autofocus}
        upload={p.imageUpload && (async file => ({url: await p.imageUpload!(file), image: true}))} plainText={p.plainText} report={setStatus}
        ready={(controls, root) => {
          p.controls?.(controls);
          const input = root?.querySelector<HTMLElement>(".cm-content");
          if (input) p.inputRef?.(input);
        }} />
    </Suspense>
    <Show when={status()}><small role="status">{status()}</small></Show>
  </div>;
}

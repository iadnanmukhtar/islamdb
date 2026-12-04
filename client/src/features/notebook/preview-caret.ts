import { caretOffset } from "../markdown-editor/editor-caret";

export type NoteCaret = { offset: number; top: number };

export function previewCaret(
  body: string,
  preview: HTMLElement,
  event: MouseEvent,
): NoteCaret {
  const source = { value: body };
  const offset = caretOffset(source, preview, event);
  const range = caretOffset(source, preview, null, offset);
  return { offset, top: range?.getBoundingClientRect().top ?? event.clientY };
}

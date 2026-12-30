import { lazy } from "solid-js";

export type MarkdownControls = {
  format: (command: string, value?: string) => void;
  scrollToLine: (line: number, margin: number) => void;
};
export const LiveMarkdownEditor = lazy(() => import("./live-markdown-editor"));

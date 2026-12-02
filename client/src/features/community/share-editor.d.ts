export function caretOffset(editor: {value: string}, surface: HTMLElement, event: MouseEvent): number;
export function caretOffset(editor: {value: string}, surface: HTMLElement, event: null, offset: number): Range | null;
export function install(source: HTMLTextAreaElement, modeSlot?: HTMLElement): {
  dispose(): void;
  hydrate(): void;
  format(command: string, arg?: string): void;
  restoreSourceSelection(start: number, end: number): void;
  readonly mode: string;
};

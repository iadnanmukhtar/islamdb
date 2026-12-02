export function caretRect(editor: HTMLTextAreaElement, offset?: number): {top:number; bottom:number; left:number};
export function installWiki(
  editor: HTMLTextAreaElement,
  popup: HTMLElement,
  search: (query: string) => Promise<{ notes: { title: string }[] }>,
): () => void;

// A local file never becomes a Notebook row or enters the Drive sync queue.
export type MarkdownSource = File | FileSystemFileHandle;
export interface MarkdownDocument {
  name: string;
  source: MarkdownSource;
  original: string;
}

export type MarkdownBrowser = Window & {
  LaunchParams?: {prototype: object};
  launchQueue?: {setConsumer: (consumer: (launch: {files?: FileSystemFileHandle[]}) => void) => void};
  showOpenFilePicker?: (options: {types: {description: string; accept: Record<string,string[]>}[]}) =>
    Promise<FileSystemFileHandle[]>;
};

export async function readMarkdown(source: MarkdownSource): Promise<MarkdownDocument> {
  if (!/\.md$/i.test(source.name)) throw Error("Choose a Markdown file ending in .md.");
  const file = source instanceof File ? source : await source.getFile();
  const bytes = await file.arrayBuffer();
  let original: string;
  try {
    // Keep a UTF-8 BOM so saving a file does not silently remove it.
    original = new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(bytes);
  } catch {
    throw Error("This file isn’t UTF-8. Convert it to UTF-8 before editing.");
  }
  if (original.includes("\0")) throw Error("This file does not contain plain Markdown text.");
  return {name:file.name, source, original};
}

export async function writeMarkdown(doc: MarkdownDocument, text: string) {
  if (doc.source instanceof File) throw Error("Use Download copy to save your changes.");
  // Request a writable stream only after an explicit Save. Compare the current
  // contents after acquiring the writer, before committing any replacement.
  const options = {mode:"exclusive", keepExistingData:false};
  const stream = await doc.source.createWritable(options);
  try {
    const disk = await readMarkdown(doc.source);
    if (disk.original !== doc.original)
      throw Error("This file changed elsewhere. Download a copy to keep both versions.");
    await stream.write(text);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

export function downloadFile(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

import { auth, json } from "../../shared/data";

export async function communityReferenceEdits(
  source: string,
  at: number,
): Promise<{ start: number; end: number; text: string }[] | undefined> {
  if (!auth() || source[at] !== "\n") return;
  const line = source.slice(source.lastIndexOf("\n", at - 1) + 1, at).trim();
  if (
    !/^(?:quran:(?:[a-z0-9-]+:)?\d+:?\d*(?:-\d+)?|[a-z][a-z0-9-]*:\d+[a-z]?)$/i.test(
      line,
    )
  )
    return;
  try {
    const { edits } = await json("/notebook/auto-expand", "POST", {
      markdown: source,
      newlineOffset: at,
    });
    return edits;
  } catch {}
}

export async function expandCommunityReference(
  editor: HTMLTextAreaElement,
  event: InputEvent,
) {
  if (
    event.isComposing ||
    !["insertLineBreak", "insertParagraph"].includes(event.inputType)
  )
    return;
  const source = editor.value;
  const edits = await communityReferenceEdits(
    source,
    editor.selectionStart - 1,
  );
  if (!editor.isConnected || editor.value !== source || !edits?.length) return;
  for (const edit of [...edits].reverse())
    editor.setRangeText(edit.text, edit.start, edit.end, "preserve");
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}

import { auth, json } from "../../shared/data";

export async function expandCommunityReference(
  editor: HTMLTextAreaElement,
  event: InputEvent,
) {
  const source = editor.value,
    at = editor.selectionStart - 1;
  if (
    !auth() ||
    event.isComposing ||
    !["insertLineBreak", "insertParagraph"].includes(event.inputType) ||
    source[at] !== "\n"
  )
    return;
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
    if (!editor.isConnected || editor.value !== source || !edits?.length)
      return;
    for (const edit of [...edits].reverse())
      editor.setRangeText(edit.text, edit.start, edit.end, "preserve");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  } catch {}
}

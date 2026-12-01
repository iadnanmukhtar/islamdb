import { load, type Row } from "../../shared/data";

export async function shareRows(path: string) {
  let offset = 0,
    book: Row | undefined;
  const items: Row[] = [];
  do {
    const page = await load(path + "?limit=100&offset=" + offset);
    book ??= page.book;
    items.push(...(page.items || []));
    if (page.nextOffset == null) break;
    if (page.nextOffset <= offset)
      throw Error("The selected passage could not be loaded.");
    offset = page.nextOffset;
  } while (true);
  return { items, book };
}

export function shareVerseText(value: string) {
  return value
    .replace(/(?:^|\n)[ \t]*\[\^[^\]\n]+\]:[^\n]*(?:\n[ \t]+[^\n]*)*/g, " ")
    .replace(/\[\^[^\]\n]+\]/g, "")
    .replace(/(?:\\?\[){2}[\s\S]*?(?:\\?\]){2}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

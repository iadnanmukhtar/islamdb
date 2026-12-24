import { json, type Row } from "../../shared/data";

export async function dictionarySearch(
  term: string,
  offset?: number,
): Promise<{ items: Row[]; total: number; dictionaryName?: string }> {
  const params = new URLSearchParams({ q: term });
  if (offset !== undefined) {
    params.set("match", "contains");
    params.set("offset", String(offset));
  }
  return (await json("/reader/quran/dictionary?" + params)) as {
    items: Row[];
    total: number;
  };
}
export { dictionaryPath } from "../../../../shared/dictionary-key";

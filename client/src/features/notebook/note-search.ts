import { normalizeSearch } from "../../../../shared/notebook-tags";
import type { Row } from "../../shared/data";
import { splitNoteFrontmatter } from "./note-frontmatter";

export function matchesNote(note: Row, query: string) {
  return !query || normalizeSearch([note.source_title, note.title, note.markdown].join(" ")).includes(query);
}

export function mostRecent(a: Row, b: Row) {
  return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
}

// Unsynced drafts may have no server timestamp yet.
export function notebookOrder(a: Row, b: Row) {
  return Number(!!b.dirty) - Number(!!a.dirty) || mostRecent(a, b) ||
    a.source_key.localeCompare(b.source_key);
}

export type NoteChange = { note: Row; markdown: string };
export type NotebookSearch = {
  current: string;
  load: () => Promise<Row[]>;
  save: (changes: NoteChange[]) => Promise<Row[]>;
  jump: (note: Row, from: number, to: number) => Promise<void>;
};

export function searchBodies(
  notes: Row[],
  query: string,
  sensitive: boolean,
  stripHeader: boolean,
) {
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(escaped, sensitive ? "gu" : "giu");
  let total = 0;
  const groups = [];
  if (query)
    for (const note of notes) {
      const { header, body }: { header: string; body: string } = stripHeader
        ? splitNoteFrontmatter(note.markdown || "")
        : { header: "", body: note.markdown };
      const hits: { from: number; to: number }[] = [];
      for (const m of body.matchAll(pattern))
        hits.push({ from: m.index, to: m.index + m[0].length });
      if (!hits.length) continue;
      groups.push({ note, header, body, hits, start: total });
      total += hits.length;
    }
  return { groups, total };
}

export type SearchGroup = ReturnType<typeof searchBodies>["groups"][number];

export function replaceHits(group: SearchGroup, insert: string, index?: number): NoteChange {
  const { header, body, note, hits } = group;
  const parts = [header];
  let last = 0;
  for (const hit of index === undefined ? hits : [hits[index]]) {
    parts.push(body.slice(last, hit.from), insert);
    last = hit.to;
  }
  parts.push(body.slice(last));
  return { note, markdown: parts.join("") };
}

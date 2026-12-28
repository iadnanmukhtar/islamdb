import { checkpoint } from "./note-history";
import { normalizeSearch, numericTag } from "../../../../shared/notebook-tags";
import Dexie from "dexie";
import { draftMetadata, noteFingerprint } from "./note-version";
import { db, type Row } from "../../shared/data";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { noteBodyTags } from "./note-renderer";

export function cardTags(note: Row): string[] {
  if (!note.dirty && note.hashtags && !(/\[[^\]\n]*#/.test(note.markdown || ""))) {
    // Older cached notes include numbered references in the derived tags.
    return note.hashtags.filter((tag: string) => !numericTag(tag) || note.tags?.includes(tag));
  }
  return noteBodyTags(splitNoteFrontmatter(note.markdown || "").body, note.tags || []);
}

export function notebookTagCounts(notes: Row[]) {
  const counts = new Map<string, {tag: string; count: number}>();
  for (const note of notes) {
    for (const label of cardTags(note)) {
      const key = normalizeSearch(label);
      const entry = counts.get(key);
      if (entry) entry.count++;
      else counts.set(key, {tag:label, count:1});
    }
  }
  return [...counts.values()].sort((a,b) => a.tag.localeCompare(b.tag));
}

function renameInline(body: string, key: string, name: string) {
  // Give each candidate a unique tag in a temporary copy. The same parser used
  // by the footer identifies which occurrences are prose, preserving literal source.
  const prefix = "rename" + crypto.randomUUID().replace(/-/g, "");
  const hits: {pos: number; length: number; marker: string}[] = [];
  const probe = body.replace(/#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*)/gu, (whole, label: string, pos: number) => {
    if (numericTag(label) || normalizeSearch(label) !== key) return whole;
    const marker = prefix + hits.length;
    hits.push({pos: pos + 1, length: label.length, marker});
    return "#" + marker;
  });
  if (!hits.length) return body;
  const tags = new Set(noteBodyTags(probe, []));
  for (const hit of hits.reverse()) {
    if (tags.has(hit.marker)) body = body.slice(0,hit.pos) + name + body.slice(hit.pos + hit.length);
  }
  return body;
}

export async function renameNotebookTag(owner: string, old: string, name: string) {
  const key = normalizeSearch(old), target = normalizeSearch(name);
  if (!key || !target || name.length > 200 || !/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_-]*$/u.test(name))
    throw Error("Use letters, numbers, underscores or hyphens for the tag name.");
  return db.transaction("rw", db.notes, db.noteHistory, async () => {
    const changed: Row[] = [];
    for (const note of await db.notes.where("owner").equals(owner).toArray()) {
      if (!cardTags(note).some(label => normalizeSearch(label) === key)) continue;
      if (note.conflict) throw Error("Resolve the conflicting version of “" + (note.title || note.source_title) + "” before renaming this tag.");
      const {header,body} = splitNoteFrontmatter(note.markdown || "");
      const next = renameInline(body,key,name);
      if (next !== body && numericTag(name))
        throw Error("Inline hashtags need more than numbers. Add numeric tags in the tags field.");
      const manual: string[] = note.tags || [];
      let tags = manual;
      if (manual.some(label => normalizeSearch(label) === key)) {
        const merged = new Map<string,string>();
        for (const label of manual) {
          const norm = normalizeSearch(label);
          merged.set(norm === key ? target : norm, norm === key || norm === target ? name : label);
        }
        tags = [...merged.values()];
      }
      if (next === body && tags === manual) continue;
      const baseHash = note.baseHash || (!note.dirty && note.version ? await Dexie.waitFor(noteFingerprint(note)) : undefined);
      await checkpoint(note);
      changed.push({...note, tags, baseHash, markdown: header + next, html: undefined, hashtags: noteBodyTags(next,tags),
        ...draftMetadata(owner, note)});
    }
    await db.notes.bulkPut(changed);
    return changed.map(note => note.source_key as string);
  });
}

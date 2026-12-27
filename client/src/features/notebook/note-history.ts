import { db, type Row } from "../../shared/data";

export function versionsOf(owner: string, source: string) {
  return db.noteHistory.where("[owner+source_key]").equals([owner, source]);
}

export function sameContent(a: Row, b: Row) {
  return a.title === b.title && a.markdown === b.markdown &&
    JSON.stringify(a.tags || []) === JSON.stringify(b.tags || []) &&
    JSON.stringify(a.attachments || []) === JSON.stringify(b.attachments || []);
}

// Called in the same transaction as the change it protects. Keep editable
// fields only, never the original Drive file ID, share token or sync state.
export async function checkpoint(note: Row, concurrent = false) {
  const {owner, source_key, title, markdown, tags, attachments, links_explicit} = note;
  if (!owner || !source_key || !(markdown || title)) return;
  const last = await versionsOf(owner, source_key).last();
  if (last && sameContent(last, note) && (!concurrent || last.concurrent)) return;
  await db.noteHistory.add({owner, source_key, title, markdown, tags, attachments, links_explicit,
    concurrent, time: Date.now()});
  await versionsOf(owner, source_key).reverse().offset(20).delete();
}

export function copyNote(note: Row, label: string, notes: Row[]) {
  let title = "", n = 0;
  do {
    const suffix = " (" + label + (n ? " " + (n + 1) : "") + ")";
    title = (note.title || "Note").slice(0, 500 - suffix.length) + suffix;
    n++;
  } while (notes.some(row => row.title === title));
  const now = new Date().toISOString();
  return {
    owner: note.owner, source_key: "general:" + crypto.randomUUID(), source_title: "General note",
    source_url: "/notebook", title, markdown: note.markdown || "", tags: note.tags || [],
    attachments: note.attachments, links_explicit: note.links_explicit,
    created_at: now, updated_at: now, version: 0, edit: crypto.randomUUID(), dirty: true,
  };
}

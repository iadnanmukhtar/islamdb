import { db, type Row } from "../../shared/data";

export async function cacheNotes(owner: string, notes: Row[]) {
  await db.transaction("rw", db.notes, async () => {
    for (const note of notes) {
      const saved = await db.notes.get([owner, note.source_key]);
      if (!saved?.dirty && (!saved || BigInt(saved.version || 0) <= BigInt(note.version || 0)))
        await db.notes.put({ ...note, owner });
    }
  });
}

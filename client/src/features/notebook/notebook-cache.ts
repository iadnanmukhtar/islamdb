import { checkpoint, sameContent, versionsOf } from "./note-history";
import { draftMetadata, noteFingerprint } from "./note-version";
import { noteBodyTags } from "./note-renderer";
import { splitNoteFrontmatter } from "./note-frontmatter";
import type { NoteChange } from "./note-search";
import { notebookSampler } from "../../../../shared/notebook-sampler";
import { auth, db, type Row } from "../../shared/data";
import { notebookJson } from "./notebook-request";

export async function startDeviceNotebook() {
  const owner = "device";
  await db.transaction("rw", db.notes, db.notebookStarts, async () => {
    if (await db.notebookStarts.get(owner)) return;
    if (!(await db.notes.where("owner").equals(owner).count())) {
      const now = new Date().toISOString();
      await db.notes.add({...notebookSampler, owner, tags: [], version: 1, created_at: now, updated_at: now});
    }
    await db.notebookStarts.add({owner});
  });
}

export async function cacheNotes(owner: string, notes: Row[]) {
  await db.transaction("rw", db.notes, db.noteHistory, async () => {
    for (const note of notes) {
      const saved = await db.notes.get([owner, note.source_key]);
      if (!saved?.dirty && (!saved || BigInt(saved.version || 0) <= BigInt(note.version || 0))) {
        if (saved && !sameContent(saved, note)) await checkpoint(saved);
        await db.notes.put({ ...note, owner });
      }
    }
  });
}

// Mounting the landing page, reconnecting and restoring a floating note can
// overlap. Only background refreshes join an existing read. Explicit bulk
// edits must still take a new snapshot after the last local write.
const refreshing = new Map<string, Promise<number>>();
let lastRefresh: {owner: string; time: number} | undefined;
export function refreshNotebookCards(owner: string, ifStale = false) {
  const active = refreshing.get(owner);
  if (active) return active;
  if (ifStale && lastRefresh?.owner === owner && Date.now() - lastRefresh.time < 60000)
    return Promise.resolve(0);
  lastRefresh = {owner, time: Date.now()};
  const request = syncNotebookCards(owner).finally(() => refreshing.delete(owner));
  refreshing.set(owner, request);
  return request;
}

// Compare the snapshot again at commit time. An edit, save or deletion in
// another tab may have completed while Drive was listing the folder.
export async function syncNotebookCards(owner: string) {
  const snapshot = await db.notes.where("owner").equals(owner).toArray();
  const previous = new Map(snapshot.map(note => [note.source_key, note]));
  const versions: Record<string, string> = Object.create(null);
  for (const note of snapshot) {
    const id = note.driveFileUrl?.match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/view$/)?.[1];
    if (id && note.version) versions[id] = String(note.version);
  }
  if (auth()?.uid !== owner) throw Error("Your notebook account changed.");
  const result = await notebookJson("/notebook/cards", "POST", {versions});
  if (auth()?.uid !== owner) throw Error("Your notebook account changed.");
  if (!Array.isArray(result.keys) || !Array.isArray(result.notes))
    throw Error("The notebook returned an unreadable list. Please retry.");
  const keys = new Set(result.keys);
  await db.transaction("rw", db.notes, db.noteHistory, async () => {
    const unchanged = async (key: string) => {
      const before = previous.get(key);
      const current = await db.notes.get([owner, key]);
      return !current?.dirty && !!current === !!before && current?.version === before?.version &&
        current?.revision === before?.revision && current?.driveFileUrl === before?.driveFileUrl;
    };
    for (const note of result.notes) {
      if (await unchanged(note.source_key)) {
        const before = previous.get(note.source_key);
        // An older Drive listing can arrive just after an acknowledged upload.
        if (before && before.driveFileUrl === note.driveFileUrl &&
            BigInt(before.version || 0) > BigInt(note.version || 0)) continue;
        if (before && !sameContent(before, note)) await checkpoint(before);
        await db.notes.put({...note, owner});
      }
    }
    for (const note of snapshot) {
      if (!keys.has(note.source_key) && await unchanged(note.source_key)) {
        await versionsOf(owner, note.source_key).delete();
        await db.notes.delete([owner, note.source_key]);
      }
    }
  });
  return Number(result.skipped) || 0;
}

// Commit the entire reviewed set locally or none of it. Sync uses the normal
// revision checks for each note, including edits queued before the search.
export async function saveReplacements(owner: string, changes: NoteChange[]) {
  const hashes = await Promise.all(changes.map(({note}) => note.baseHash ||
    (!note.dirty && note.version ? noteFingerprint(note) : undefined)));
  return db.transaction("rw", db.notes, db.noteHistory, async () => {
    const originals = await db.notes.bulkGet(changes.map(({note}) => [owner, note.source_key]));
    if (owner !== "device" && auth()?.uid !== owner) throw Error("Your notebook account changed.");
    const updated = changes.map(({note, markdown}, i) => {
      const saved = originals[i];
      if (!saved || note.owner !== owner || saved.markdown !== note.markdown ||
          saved.edit !== note.edit ||
          ((saved.version !== note.version || saved.revision !== note.revision) &&
           (!note.edit || saved.acknowledgedEdit !== note.edit)) ||
          saved.conflict)
        throw Error("A note changed or has a conflict. Reopen the search before replacing.");
      const body = splitNoteFrontmatter(markdown).body;
      return {...saved, markdown, html: undefined, hashtags: noteBodyTags(body, saved.tags || []),
        baseHash: saved.baseHash || hashes[i], ...draftMetadata(owner, saved)};
    });
    for (const original of originals) if (original) await checkpoint(original);
    await db.notes.bulkPut(updated);
    return updated;
  });
}

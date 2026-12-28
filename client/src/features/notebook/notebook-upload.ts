import { auth, db, type Row } from "../../shared/data";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { checkpoint } from "./note-history";
import { noteFingerprint } from "./note-version";
import { notebookJson as json } from "./notebook-request";
import { retryableSyncError } from "./notebook-sync";

export function canSync(note: Row) {
  return !!note.dirty && !note.conflict && !!(note.title?.trim() || note.markdown?.trim());
}

export function matchesUploadBase(draft: Row, hash: string) {
  return hash === draft.baseHash || draft.unconfirmedHashes?.includes(hash);
}

function verifyOwner(uid: string) {
  if (auth()?.uid !== uid) throw Error("Your notebook account changed.");
}

function validateNote(note: Row | undefined, key: string) {
  // A 200 with a missing, partial or unrelated note is not an acknowledgement.
  if (!note || note.source_key !== key || typeof note.markdown !== "string" ||
      !/^[1-9]\d*$/.test(String(note.version))) {
    throw Object.assign(Error("The notebook did not confirm this save."), {status:502});
  }
  return note;
}

export async function readRemoteNote(owner: string, key: string) {
  verifyOwner(owner);
  const data = await json("/study/notes?source=" + encodeURIComponent(key));
  verifyOwner(owner);
  return data?.note === null ? null : validateNote(data?.note, key);
}

// Commit only after the server has confirmed this exact request. A newer
// local edit inherits its predecessor's revision, never its clean state.
async function acknowledge(draft: Row, note: Row) {
  const key: [string,string] = [draft.owner,draft.source_key];
  const baseHash = await noteFingerprint(note);
  return db.transaction("rw", db.notes, async () => {
    verifyOwner(draft.owner);
    const latest = await db.notes.get(key);
    if (!latest?.dirty || latest.conflict || latest.version !== draft.version ||
        latest.revision !== draft.revision) return;
    const metadata = {version:note.version, revision:note.revision, baseHash,
      acknowledgedEdit:draft.edit, unconfirmedHashes:undefined};
    const updated: Row = latest.edit === draft.edit
      ? {...note, ...metadata, edit:draft.edit, owner:draft.owner, dirty:false, conflict:false}
      : {...latest, ...metadata};
    await db.notes.put(updated);
    return updated;
  });
}

// Called under the account's cross-window lock. Persist the attempted content
// before sending it so a tab closing during the response is recoverable.
export async function uploadDraft(draft: Row) {
  const key: [string,string] = [draft.owner, draft.source_key];
  const hash = await noteFingerprint(draft);
  const started = await db.transaction("rw", db.notes, async () => {
    verifyOwner(draft.owner);
    const saved = await db.notes.get(key);
    if (!saved || !canSync(saved) || saved.edit !== draft.edit ||
        saved.version !== draft.version || saved.revision !== draft.revision) return false;
    const hashes = [...new Set([hash, ...(saved.unconfirmedHashes || [])])].slice(0,3);
    await db.notes.update(key, {unconfirmedHashes:hashes});
    return true;
  });
  if (!started) return;
  const {unconfirmedHashes, conflictHash, baseHash, acknowledgedEdit, owner, dirty, conflict, edit, html, ...payload} = draft;
  let base = draft;
  for (let attempt = 0; ; attempt++) {
    verifyOwner(owner);
    let result;
    try {
      result = await json("/study/notes", "PUT", {...payload, version:base.version, revision:base.revision});
    } catch (error: any) {
      if (retryableSyncError(error)) throw error;
      if (error.status !== 409 || !/changed elsewhere/i.test(error.message)) {
        // A definite rejection cannot establish a new base for a later edit.
        if (error.status >= 400 && error.status < 500)
          await db.notes.update(key, {unconfirmedHashes});
        throw error;
      }
      const remote = await readRemoteNote(owner, draft.source_key);
      const remoteHash = remote && await noteFingerprint(remote);
      if (remote && remoteHash === hash) return acknowledge(draft, remote);
      if (remote && remoteHash && matchesUploadBase(draft, remoteHash)) {
        if (attempt) throw Object.assign(Error("The note is still updating."), {status:503});
        base = remote;
        continue;
      }
      await db.transaction("rw", db.notes, db.noteHistory, async () => {
        const latest = await db.notes.get(key);
        if (!latest?.dirty || latest.edit !== draft.edit) return;
        if (remote) await checkpoint({...remote, owner}, true);
        await db.notes.update(key, {conflict:true, conflictHash:remoteHash, unconfirmedHashes:undefined});
      });
      return;
    }
    const saved = validateNote(result?.note, draft.source_key);
    // The server can normalize editable YAML, but must preserve the authored body.
    if (splitNoteFrontmatter(saved.markdown).body !== splitNoteFrontmatter(draft.markdown || "").body)
      throw Object.assign(Error("The saved note did not match this edit."), {status:502});
    return acknowledge(draft, saved);
  }
}

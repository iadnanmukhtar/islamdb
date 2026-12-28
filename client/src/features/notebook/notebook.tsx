import { MarkdownFiles } from "./markdown-file-dialog";
import { DriveWizard, createDriveWizard } from "./drive-wizard";
import { checkpoint, copyNote, sameContent, versionsOf } from "./note-history";
import { isNotebookApp } from "../../shared/notebook-path";
import { createNotebookInstall, lastNote, rememberNote, useNotebookLinks } from "./notebook-app";
import { Portal } from "solid-js/web";
import type { FloatingMode, NoteRequest } from "./note-host";
import { samplerDefaults } from "./sampler-defaults";
import { createNotebookSettings, NotebookSettingsPanel } from "./notebook-settings";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { linksToNote, normalizeNoteTitle } from "../../../../shared/notebook-links";
import { renderNoteFragment } from "./note-renderer";
import { mediaIds } from "../../../../shared/notebook-media";
import { currentUser, signedInUser } from "../account/google-sign-in";
import { noteFootnoteChanges, applyFootnoteChanges } from "./note-footnotes";
import { draftMetadata, noteFingerprint } from "./note-version";
import type { NoteChange } from "./note-search";
import { renameNotebookTag } from "./note-tag-rename";
import { cacheNotes, saveReplacements, startDeviceNotebook, syncNotebookCards } from "./notebook-cache";
import { createSyncSchedule, onSyncOpportunity, retryableSyncError } from "./notebook-sync";
import { NotebookLanding } from "./notebook-landing";
import { NoteDialog } from "./note-dialog";

import {
  Show,
  batch,
  onMount,
  onCleanup,
  createSignal,
  createMemo,
  untrack,
  createEffect,
} from "solid-js";
import Dexie from "dexie";
import { useLocation } from "@solidjs/router";
import { auth, db, type Row } from "../../shared/data";
import { notebookJson as json, notebookResponse } from "./notebook-request";
import { isCitation } from "../../shared/text";
export default function Notebook(
  props: {
    landing?: HTMLElement;
    pending: (uid: string, value: boolean) => void;
    request?: NoteRequest;
    consume: () => void;
    active: (value: false | "visible" | "minimized") => void;
    remember: (owner: string, key?: string, mode?: FloatingMode, note?: Row) => void;
  },
) {
  const loc = useLocation();
  const app = () => isNotebookApp(loc.pathname);
  if (app()) useNotebookLinks();
  const install = createNotebookInstall();
  const [fileGuide, setFileGuide] = createSignal(false);
  const openFiles = () => setFileGuide(true);
  const filters = { query: "", tag: "" };
  const [starting, setStarting] = createSignal(app());
  const [expanded, setExpanded] = createSignal(false);

  const [floating, setFloating] = createSignal<FloatingMode>();
  function leaveNoteRoute() {
    expand(false);
    if (props.landing && location.search) history.replaceState(history.state, "", loc.pathname);
  }
  function float(mode: FloatingMode) {
    const draft = current();
    // Title and citation links can create a draft before the first input event.
    if (draft && !draft.version && !draft.dirty && (draft.title?.trim() || draft.markdown?.trim()))
      updateFields({});
    leaveNoteRoute();
    setFloating(mode);
  }
  let returnUrl = "",
    routeGeneration = 0;
  let writing = 0;
  const branches = new WeakMap<Row, Row>();
  let lastCheckpoint = 0;
  let checkpointSource = "";
  let pendingWrite: Promise<unknown> = Promise.resolve();
  function expand(value: boolean) {
    if (value) {
      if (!expanded())
        returnUrl = location.pathname + location.search + location.hash;
      const url = new URL(
        returnUrl.startsWith("/quran/") ? "/quran/notebook" : "/notebook",
        location.origin,
      );
      url.searchParams.set("note_source", current()!.source_key);
      history.replaceState(history.state, "", url);
    } else if (expanded())
      history.replaceState(history.state, "", returnUrl || "/notebook");
    setExpanded(value);
  }
  let editedMarkdownKey: string | undefined;
  function tidyFootnotes(explicitSave = false) {
    const note = current();
    if (!note || (!explicitSave && editedMarkdownKey !== note.source_key)) return;
    const markdown = String(note.markdown || "");
    const changes = noteFootnoteChanges(markdown);
    if (changes.length) update("markdown", applyFootnoteChanges(markdown, changes));
    editedMarkdownKey = undefined;
  }
  function syncPendingNote() {
    clearTimeout(timer);
    const draft = current();
    return draft?.dirty && accountOwnsNotebook() && navigator.onLine
      ? pendingWrite.then(() => flush([draft.source_key]))
      : pendingWrite;
  }
  function close() {
    tidyFootnotes();
    ++routeGeneration;
    const syncing = syncPendingNote();
    leaveNoteRoute();
    if (!app()) props.remember(owner(), current()?.source_key);
    setFloating(undefined);
    setEditing(false);
    setCurrent(undefined);
    setStatus("");
    void syncing.catch((e) => { if (!current()) setStatus(e.message); });
  }
  function open(note?: Row) {
    const reopeningEditedNote = note && note.source_key === editedMarkdownKey;
    tidyFootnotes();
    if (reopeningEditedNote) note = current();
    const previousKey = current()?.source_key;
    void syncPendingNote().catch((e) => {
      if (current()?.source_key === previousKey) setStatus(e.message);
    });
    setStatus("");
    if (note) setCurrent(note);
    else blank();
    setEditing(true);
    if (app() && location.search) history.replaceState(history.state, "", loc.pathname);
    else if (expanded()) expand(true);
  }
  async function openStored(selected?: Row, mode?: FloatingMode) {
    // Never publish a new window mode against the outgoing note while loading.
    const activate = (note?: Row) => batch(() => {
      open(note);
      setStarting(false);
      setFloating(mode);
    });
    const request = ++routeGeneration;
    if (!selected?.version && !selected?.dirty) {
      activate(selected);
      return;
    }
    const uid = owner();
    const key: [string, string] = [uid, selected.source_key];
    let note = (await db.notes.get(key)) || selected;
    if (request !== routeGeneration || uid !== owner()) return;
    const opened = note;
    activate(opened);
    // Closing, navigating or typing takes precedence over a late Drive refresh.
    const stillOpen = () => request === routeGeneration && owner() === uid && current() === opened;
    const resolveConflict = async (resolved: Row) => db.transaction("rw", db.notes, async () => {
      const saved = await db.notes.get(key);
      if (!stillOpen() || !saved?.conflict || saved.edit !== opened.edit) return saved || opened;
      await db.notes.put(resolved);
      return resolved;
    });
    if (accountOwnsNotebook() && navigator.onLine && (!note.dirty || note.conflict)) {
      try {
        const { note: remote } = await json(
          "/study/notes?source=" + encodeURIComponent(selected.source_key),
        );
        if (!stillOpen()) return;
        if (!note.dirty && remote) {
          await cacheNotes(uid, [remote]);
          note = (await db.notes.get(key)) || remote;
        } else if (note.conflict) {
          if (!remote && !note.version) {
            note = { ...note, conflict: false };
            note = await resolveConflict(note);
          } else if (remote) {
            const fingerprint = await noteFingerprint(remote);
            const localFingerprint = await noteFingerprint(note);
            if (!stillOpen()) return;
            if (fingerprint === localFingerprint) {
              note = { ...remote, owner: uid, dirty: false };
              note = await resolveConflict(note);
            } else if (
              matchesUploadBase(note, fingerprint) ||
              (note.revision
                ? note.revision === remote.revision
                : note.version === remote.version)
            ) {
              note = {
                ...note,
                conflict: false,
                version: remote.version,
                revision: remote.revision,
              };
              note = await resolveConflict(note);
            }
          }
        }
      } catch (error) {
        if (stillOpen()) setStatus((error as Error).message);
        return;
      }
    }
    if (stillOpen() && note !== opened) setCurrent(note);
  }
  const settings = createNotebookSettings();
  const [owner, setOwner] = createSignal(""),
    [list, setList] = createSignal<Row[]>([]),
    [current, setCurrent] = createSignal<Row>(),
    [status, setStatus] = createSignal(""),
    [offset, setOffset] = createSignal(0),
    [more, setMore] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const wizard = createDriveWizard(() => !app() || !editing());
  const [remoteBacklinks, setRemoteBacklinks] = createSignal<Row[]>();
  const backlinkSource = createMemo(() => current()?.source_key);
  const title = createMemo(() => current()?.title || "");
  // The live query confirms the first local write. An untouched blank draft
  // should never displace the previous note on the next launch.
  const savedAppNote = createMemo(() => {
    const key = app() && backlinkSource();
    return key && list().some(note => note.source_key === key) ? key : undefined;
  });
  createEffect(() => {
    const key = savedAppNote();
    if (key) rememberNote(owner(), key);
  });
  function accountOwnsNotebook() {
    return !!owner() && owner() === auth()?.uid;
  }
  // Keep an open device draft under its original owner until the editor closes.
  createEffect(() => {
    const uid = signedInUser()?.uid;
    if (uid && owner() === "device" && !editing()) {
      setList([]);
      setOwner(uid);
      void refresh().catch(e => setStatus(e.message));
    }
  });
  createEffect(() => {
    const uid = owner();
    if (!uid) return;
    const subscription = Dexie.liveQuery(() => db.notes.where("owner").equals(uid).toArray())
      .subscribe({next: notes => {
        if (owner() !== uid) return;
        const active = current();
        const latest = active && notes.find(n => n.source_key === active.source_key);
        // Only close an editor for a previously stored row. An untouched
        // new note has no row, and a live query can lag a local write.
        if (active && !latest && !writing && list().some(n => n.source_key === active.source_key)) {
          void db.notes.get([uid, active.source_key]).then(row => {
            if (row || current() !== active || owner() !== uid || writing) return;
            editedMarkdownKey = undefined;
            close();
          }).catch(e => setStatus(e.message));
        }
        if (active && latest && !writing &&
            (active.edit !== latest.edit || active.version !== latest.version ||
             active.revision !== latest.revision || !!active.dirty !== !!latest.dirty || !!active.conflict !== !!latest.conflict)) {
          void db.notes.get([uid, active.source_key]).then(row => {
            if (!row || current() !== active || owner() !== uid || writing) return;
            if (!sameContent(active, row)) {
              editedMarkdownKey = undefined;
              setStatus("Updated from another window or device.");
            }
            if (active.dirty && !row.dirty && active.edit === row.edit && !row.conflict)
              setStatus("Synced to your notebook.");
            setCurrent(row);
          }).catch(e => setStatus(e.message));
        }
        setList(notes);
        props.pending(uid, notes.some(canSync));
      }, error: err => setStatus(String(err))});
    onCleanup(() => subscription.unsubscribe());
  });
  async function refresh() {
    const uid = owner();
    const notes = await db.notes.where("owner").equals(uid).toArray();
    if (owner() === uid) setList(notes);
  }
  function blank(text = "", name = "") {
    setCurrent({
      owner: owner(),
      source_key: "general:" + crypto.randomUUID(),
      source_title: "General note",
      source_url: "/notebook",
      markdown: text,
      title: name,
      tags: [],
      version: 0,
    });
  }
  async function pull(page = 0) {
    if (!accountOwnsNotebook()) return;
    const uid = owner();
    const r = await json("/study/notes?offset=" + page);
    if (uid !== owner() || !accountOwnsNotebook()) return;
    await cacheNotes(uid, r.notes);
    setOffset(page);
    setMore(r.hasMore);
    await refresh();
  }
  function isCurrentEdit(draft: Row) {
    const active = current();
    return !!active && (!draft.owner || draft.owner === owner()) && active.source_key === draft.source_key && active.edit === draft.edit;
  }
  function isSynced(draft: Row) {
    return isCurrentEdit(draft) && !current()?.dirty && !current()?.conflict;
  }
  function matchesUploadBase(draft: Row, hash: string) {
    return hash === draft.baseHash || draft.unconfirmedHashes?.includes(hash);
  }
  // A lost response can leave Drive one save ahead of the local version.
  // Only accept an exact match to content this draft actually tried to save.
  async function rememberAttempt(draft: Row) {
    const hash = await noteFingerprint(draft);
    const key: [string,string] = [draft.owner,draft.source_key];
    await db.transaction("rw", db.notes, async () => {
      const saved = await db.notes.get(key);
      if (!saved?.dirty || saved.version !== draft.version || saved.revision !== draft.revision) return;
      const hashes = [...new Set([hash, ...(saved.unconfirmedHashes || [])])].slice(0, 3);
      await db.notes.update(key, {unconfirmedHashes:hashes});
    });
  }
  async function uploadDraft(draft: Row): Promise<Row | undefined> {
    const {unconfirmedHashes, conflictHash, ...payload} = draft;
    const put = (base: Row) => {
      if (auth()?.uid !== draft.owner) throw Error("Your notebook account changed.");
      return json("/study/notes", "PUT", {
        ...payload,
        version: base.version,
        revision: base.revision,
      });
    };
    try {
      return (await put(draft)).note;
    } catch (e: any) {
      if (e.status !== 409 || !/changed elsewhere/i.test(e.message))
        throw e;
      const { note: remote } = await json(
        "/study/notes?source=" + encodeURIComponent(draft.source_key),
      );
      const remoteHash = remote && (await noteFingerprint(remote));
      if (remoteHash && remoteHash === (await noteFingerprint(draft))) {
        return remote; // A previous save succeeded but its response was lost.
      } else if (remoteHash && matchesUploadBase(draft, remoteHash)) {
        return (await put(remote)).note;
      } else {
        await db.transaction("rw", db.notes, db.noteHistory, async () => {
          const key: [string, string] = [draft.owner, draft.source_key];
          const latest = await db.notes.get(key);
          if (!latest?.dirty || latest.edit !== draft.edit) return;
          if (remote) await checkpoint({...remote, owner: draft.owner}, true);
          await db.notes.update(key, {conflict: true, conflictHash: remoteHash || null});
        });
        return;
      }
    }
  }
  function canSync(note: Row) {
    return note.dirty && !note.conflict && !!(note.title?.trim() || note.markdown?.trim());
  }
  const invalid = new Map<string, string>();
  const [uploading, setUploading] = createSignal<Row>();
  const [failedEdit, setFailedEdit] = createSignal<string>();
  const savedLocally = "Saved on this device.";
  function reportUploadError(draft: Row, error: any) {
    if (!isCurrentEdit(draft) || !current()?.dirty) return;
    if (retryableSyncError(error)) {
      setFailedEdit(draft.edit);
      setStatus(savedLocally);
    } else setStatus(savedLocally + " " + error.message);
  }
  function needsRetry(draft: Row) {
    return canSync(draft) && (!draft.edit || invalid.get(draft.source_key) !== draft.edit);
  }
  async function flush(keys?: string[], automatic = false) {
    const uid = owner();
    if (!accountOwnsNotebook()) return;
    await navigator.locks.request("islamdb-notes-" + uid, async () => {
      const drafts = keys
        ? await db.notes.bulkGet(keys.map(key => [uid, key]))
        : await db.notes.where("owner").equals(uid).toArray();
      for (const draft of drafts) {
        if (uid !== owner() || !accountOwnsNotebook()) return;
        if (!draft || !(automatic ? needsRetry(draft) : canSync(draft))) continue;
        invalid.delete(draft.source_key);
        setUploading(draft);
        const note = await uploadDraft(draft).catch(async (e: any) => {
          if (retryableSyncError(e)) await rememberAttempt(draft);
          // Validation failures belong to one draft. Keep retrying the others.
          const validation = e.status === 400 || e.status === 422 ||
            (e.status === 409 && /already have a note with this title/i.test(e.message));
          if (validation && draft.edit) invalid.set(draft.source_key, draft.edit);
          // A failure for one file must not starve other queued files.
          if (keys) throw e;
          reportUploadError(draft, e);
        }).finally(() => setUploading(undefined));
        if (!note) continue;
        const baseHash = await noteFingerprint(note);
        await db.transaction("rw", db.notes, async () => {
          const key: [string, string] = [uid, draft.source_key];
          const latest = await db.notes.get(key);
          if (!latest || !latest.dirty || latest.conflict) return;
          const updated =
            latest.edit === draft.edit
              ? {
                  ...note,
                  edit: draft.edit,
                  owner: uid,
                  dirty: false,
                  conflict: false,
                  acknowledgedEdit: draft.edit,
                  baseHash,
                }
              : {
                  ...latest,
                  unconfirmedHashes: undefined,
                  version: note.version,
                  revision: note.revision,
                  acknowledgedEdit: draft.edit,
                  baseHash,
                };
          await db.notes.put(updated);
          if (owner() === draft.owner && current()?.source_key === draft.source_key)
            setCurrent((c) =>
              c?.edit === latest.edit && latest.edit === draft.edit
                ? updated
                : {
                    ...c!,
                    version: note.version,
                    revision: note.revision,
                    baseHash,
                  },
            );
        });
        if (!keys && isSynced(draft))
          setStatus("Synced to your notebook.");
      }
      await refresh();
    });
  }
  // A failed request can leave the browser online indefinitely. Retry only
  // while account edits are pending, with one outstanding pass per window.
  const hasPending = createMemo(() => accountOwnsNotebook() && list().some(canSync));
  let retrying = false;
  async function retrySync(force = false) {
    if (retrying || !navigator.onLine || !accountOwnsNotebook()) return;
    if (!force && !list().some(needsRetry)) return;
    const uid = owner();
    retrying = true;
    try {
      await pendingWrite;
      if (uid === owner() && (force || hasPending())) await flush(undefined, !force);
    } catch (error) {
      // Upload failures are handled against their own draft in flush. Never
      // label the open note with an unrelated queue or storage failure.
      if (uid === owner() && !current()) setStatus((error as Error).message);
    } finally {
      retrying = false;
    }
  }
  const syncSchedule = createSyncSchedule(hasPending, retrySync);
  function pendingSync() {
    const note = current();
    if (!note || !accountOwnsNotebook() || !canSync(note) ||
        (status() && status() !== savedLocally) || !list().some(row =>
          row.source_key === note.source_key && row.edit === note.edit && row.dirty)) return;
    if (!syncSchedule.online()) return "offline";
    const active = uploading();
    if (active && isCurrentEdit(active)) return "sending";
    if (wizard.setup()) return "connect";
    return failedEdit() === note.edit ? "retry" : "pending";
  }
  async function syncNow() {
    const draft = current();
    if (!draft || !accountOwnsNotebook() || !navigator.onLine || !canSync(draft)) return;
    clearTimeout(timer);
    try {
      await pendingWrite;
      if (!isCurrentEdit(draft)) return;
      await flush([draft.source_key]);
      if (isSynced(draft)) setStatus("Synced to your notebook.");
    } catch (error) {
      reportUploadError(draft, error);
    }
  }
  async function recover(version: Row) {
    await pendingWrite;
    if (version.owner !== owner() || version.source_key !== current()?.source_key)
      throw Error("Reopen version history for this note.");
    const copy = copyNote(version, "recovered", list());
    await db.notes.add(copy);
    if (owner() !== copy.owner) return;
    open(copy);
    await refresh();
    if (accountOwnsNotebook() && navigator.onLine) await flush([copy.source_key]);
  }
  async function resolveVersion(keepBoth: boolean) {
    await pendingWrite;
    const local = current();
    if (!local?.conflict) return;
    if (!accountOwnsNotebook() || !navigator.onLine) throw Error("Reconnect to resolve these versions.");
    const {note: remote} = await json("/study/notes?source=" + encodeURIComponent(local.source_key));
    const hash = remote ? await noteFingerprint(remote) : null;
    const copy = keepBoth ? copyNote(local, "local copy", list()) : undefined;
    const key: [string,string] = [local.owner, local.source_key];
    const resolved = await db.transaction("rw", db.notes, db.noteHistory, async () => {
      const saved = await db.notes.get(key);
      if (!saved?.conflict || saved.edit !== local.edit || current() !== local || !accountOwnsNotebook() || local.owner !== owner())
        throw Error("This note changed. Review it before choosing a version.");
      if (copy) {
        await checkpoint(local, true);
        await db.notes.add(copy);
        if (remote) await db.notes.put({...remote, owner:local.owner});
        else await db.notes.delete(key);
        return copy;
      }
      if (remote) await checkpoint({...remote,owner:local.owner}, true);
      if (saved.conflictHash !== undefined && hash !== saved.conflictHash) {
        await db.notes.update(key, {conflictHash:hash});
        return;
      }
      // Reuse the normal conditional upload. A later edit still wins a fresh conflict check.
      const next = {...saved, conflict:false, conflictHash:undefined, unconfirmedHashes:undefined,
        baseHash:hash, version:remote?.version ?? 0, revision:remote?.revision, ...draftMetadata(local.owner,saved)};
      await db.notes.put(next);
      return next;
    });
    if (!resolved) throw Error("The other version changed again. Check version history before choosing.");
    if (current() !== local) return;
    if (copy) open(copy);
    else setCurrent(resolved);
    setStatus(savedLocally);
    await refresh();
    if (isCurrentEdit(resolved)) await syncNow();
  }
  async function save(keepSamplerFormatting = false) {
    let draft: Row | undefined;
    let savedOnDevice = false;
    try {
      if (keepSamplerFormatting) editedMarkdownKey = undefined;
      else tidyFootnotes(true);
      draft = current();
      if (!draft || !(draft.title?.trim() || draft.markdown?.trim())) return;
      await pendingWrite;
      if (!isCurrentEdit(draft)) return false;
      if (!draft.dirty && !draft.version) {
        updateFields({});
        draft = current();
        await pendingWrite;
        if (!draft || !isCurrentEdit(draft)) return false;
      }
      savedOnDevice = true;
      await refresh();
      if (!isCurrentEdit(draft)) return false;
      setStatus(savedLocally);
      if (accountOwnsNotebook() && navigator.onLine) {
        clearTimeout(timer);
        await flush([draft.source_key]);
        if (!isSynced(draft)) return false;
        setStatus("Synced to your notebook.");
      }
      return true;
    } catch (e: any) {
      if (draft && !isCurrentEdit(draft)) return false;
      if (savedOnDevice && draft) reportUploadError(draft, e);
      else setStatus("Could not save on this device. " + e.message);
    }
  }
  async function selectRoute(request?: NoteRequest) {
    const source = request?.source;
    const generation = ++routeGeneration;
    const uid = owner();
    const q = new URLSearchParams(loc.search);
    const key = source?.source_key || q.get("note_source");
    const name = q.get("title") || q.get("note");
    const cite = q.get("cite");
    if (!key && !name && !(cite && isCitation(cite))) return;
    if (request && key === current()?.source_key) {
      float("mini");
      return;
    }
    if (current()) {
      tidyFootnotes();
      void syncPendingNote().catch(e => { if (generation === routeGeneration && !editing()) setStatus(e.message); });
      await pendingWrite;
    }
    if (generation !== routeGeneration) return;
    const mode = request?.restore ? "mini" : undefined;
    batch(() => {
      setCurrent(undefined);
      setExpanded(false);
      setFloating(mode);
      setEditing(!request?.restore);
    });
    let note: Row | undefined;
    if (key) {
      note = await db.notes.get([uid, key]);
      if (generation !== routeGeneration || uid !== owner()) return;
      if (request?.restore && note) {
        await openStored(note, mode);
        return;
      }
      if (accountOwnsNotebook() && navigator.onLine && !note?.dirty) {
        const result = await json(
          "/study/notes?source=" +
            encodeURIComponent(key) +
            (source ? "&context=1" : ""),
        );
        note = result.note
          ? { ...source, source_key: key, ...result.note }
          : result.source || (request?.restore ? undefined : source);
        if (generation !== routeGeneration || uid !== owner()) return;
        if (note?.version) {
          await cacheNotes(uid, [note]);
          note = await db.notes.get([uid, key]) || note;
        }
      }
      if (request?.restore && !note && source?.markdown == null) {
        const offline = accountOwnsNotebook() && !navigator.onLine;
        props.remember(owner(), key, offline ? "minimized" : undefined);
        return;
      }
      note ||= source;
      if (!note) throw Error("This note could not be found.");
    } else if (name) {
      note = (await db.notes.where("owner").equals(owner()).toArray()).find(
        (n) => n.title === name,
      );
      if (!note && accountOwnsNotebook() && navigator.onLine) {
        const r = await json("/study/notes?q=" + encodeURIComponent(name));
        note = r.notes.find((n: Row) => n.title === name);
      }
    }
    if (generation !== routeGeneration) return;
    if (note?.conflict) await openStored(note, mode);
    else if (note) open(note);
    else if (name) {
      blank("", name);
      setEditing(true);
    } else if (cite && isCitation(cite)) {
      blank("![[" + cite.replace(/^\//, "") + "]]");
      setEditing(true);
    }
    if (!source && key && current() && !app()) {
      expand(true);
      returnUrl = loc.pathname;
    }
  }
  onMount(() => {
    const preferences = settings.refresh();
    let checking = false;
    async function refreshOpenNote() {
      const active = current(), uid = owner();
      if (checking || !active?.version || active.dirty || writing || !accountOwnsNotebook() ||
          !navigator.onLine || document.hidden) return;
      checking = true;
      try {
        const {note} = await json("/study/notes?source=" + encodeURIComponent(active.source_key));
        if (current() === active && owner() === uid && note?.source_key === active.source_key &&
            (note.version !== active.version || note.revision !== active.revision))
          await cacheNotes(uid, [note]);
      } catch { /* Keep the cached note until the next refresh. */ }
      finally { checking = false; }
    }
    const checkTimer = setInterval(refreshOpenNote, 60000);
    onCleanup(() => clearInterval(checkTimer));
    onSyncOpportunity(reconnected => {
      void refreshOpenNote();
      if (reconnected) void settings.refresh();
      void retrySync(reconnected);
    });
    (async () => {
      if (props.landing && auth() && navigator.onLine)
        await currentUser().catch(() => null);
      if (!auth()) await startDeviceNotebook();
      const uid = auth()?.uid || "device";
      setOwner(uid);
      const generation = routeGeneration;
      await refresh();
      // Give account preferences a chance to arrive without blocking offline startup.
      if (app() && uid !== "device" && !editing())
        await Promise.race([preferences, new Promise(resolve => setTimeout(resolve, 1000))]);
      // A note link starts editing before its lookup. Other query parameters
      // should not keep a normal app launch from restoring the last note.
      if (app() && settings.active().reopenLast && uid === owner() && generation === routeGeneration && !editing()) {
        const previous = lastNote(uid, list());
        // The initial snapshot is already local. Refresh the selected note in
        // the background without waiting on Drive before showing the editor.
        void openStored(previous).catch(e => { setStarting(false); setStatus(e.message); });
      } else setStarting(false);

      if (hasPending()) await retrySync();
    })().catch(e => { setStarting(false); setStatus(e.message); });
  });
  // Retry a Drive-blocked deep link only while it is still the active request.
  let resumeAfterDrive: (() => void) | undefined;
  onMount(() => {
    const resume = () => resumeAfterDrive?.();
    document.addEventListener("notebookDriveConnected", resume);
    onCleanup(() => document.removeEventListener("notebookDriveConnected", resume));
  });
  function loadSelection(request?: NoteRequest) {
    resumeAfterDrive = undefined;
    const uid = owner();
    const selection = selectRoute(request);
    const generation = routeGeneration;
    void selection.catch(e => {
      if (generation !== routeGeneration || owner() !== uid) return;
      if (request?.restore) {
        // A failed lookup is retryable. Only a confirmed missing note is removed.
        if (!current()) props.remember(uid, request.source.source_key, "minimized");
        return;
      }
      if (e.status === 428) resumeAfterDrive = () => {
        if (generation === routeGeneration && uid === owner() && editing() && !current())
          loadSelection(request);
      };
      setStatus(e.message);
      setEditing(true);
    }).finally(() => {
      if (request && props.request === request) props.consume();
    });
  }
  createEffect(() => {
    const request = props.request;
    const search = !request && props.landing && loc.search && location.search;
    if (!owner() || (!request && !search)) return;
    untrack(() => loadSelection(request));
  });
  createEffect(() => {
    const isOpen = editing();
    props.active(isOpen && (floating() === "minimized" ? "minimized" : "visible"));
    if (isOpen && backlinkSource()) {
      const mode = floating();
      const key = backlinkSource();
      if (!app()) untrack(() => props.remember(owner(), key, mode, current()));
    }
  });
  createEffect(() => {
    signedInUser();
    if (owner() && owner() !== "device" && owner() !== auth()?.uid) {
      untrack(close);
      setList([]);
      setOwner(auth()?.uid || "device");
    }
  });
  const back = createMemo(() => {
    const key = backlinkSource();
    if (!key || !editing()) return [];
    const name = title();
    const local = list();
    const uniqueTitle = local.some(n => n.source_key !== key && normalizeNoteTitle(n.title) === normalizeNoteTitle(name)) ? "" : name;
    const remote = remoteBacklinks();
    const matches = new Map((remote || []).map(n => [n.source_key, n]));
    for (const n of local) {
      if (n.source_key === key || (remote && !n.dirty)) continue;
      matches.delete(n.source_key);
      const markdown = String(n.markdown || "");
      const {body} = splitNoteFrontmatter(markdown);
      if (!/\[\[|notebook/i.test(body)) continue;
      const template = document.createElement("template");
      template.innerHTML = n.html || renderNoteFragment(body);
      if ([...template.content.querySelectorAll("a[href]")].some(a =>
        linksToNote(a.getAttribute("href")!, a.getAttribute("data-notebook-wiki"), key, uniqueTitle, location.origin)))
        matches.set(n.source_key, n);
    }
    matches.delete(key);
    return [...matches.values()].sort((a,b) => (a.title || a.source_title || "").localeCompare(b.title || b.source_title || ""));
  });
  createEffect(() => {
    const key = backlinkSource(), name = title();
    setRemoteBacklinks(undefined);
    if (!editing() || !key || !accountOwnsNotebook() || !navigator.onLine) return;
    let active = true;
    const timer = setTimeout(() => {
      void json("/notebook/backlinks?" + new URLSearchParams({source:key, title:name}))
        .then(r => { if (active) setRemoteBacklinks(r.notes); })
        .catch(() => {});
    }, 250);
    onCleanup(() => { active = false; clearTimeout(timer); });
  });
  let timer: ReturnType<typeof setTimeout>;
  onCleanup(() => {
    tidyFootnotes();
    clearTimeout(timer);
    void syncPendingNote().catch(() => {});
  });
  function update(field: string, value: any) {
    updateFields({[field]: value});
  }
  function updateFields(fields: Row) {
    const previous = current()!;
    if ("markdown" in fields) editedMarkdownKey = previous.source_key;
    const removed = new Set<string>(previous.removed_media);
    if ("markdown" in fields && previous.markdown?.includes("drive.google.com/file/d/")) {
      const retained = mediaIds(fields.markdown);
      for (const id of mediaIds(previous.markdown)) if (!retained.has(id)) removed.add(id);
    }
    const note: Row = {
      ...previous,
      ...(removed.size && {removed_media: [...removed]}),
      ...("markdown" in fields && { html: undefined }),
      ...("attachments" in fields && {
        links_explicit: true,
        links_edited: true,
        attachment_edit: true,
      }),
      ...fields,
      ...draftMetadata(owner(), previous),
    };
    props.pending(note.owner, true);
    setCurrent(note);
    setStatus("Saving on this device…");
    clearTimeout(timer);
    const base =
      previous.baseHash ||
      (!previous.dirty && previous.version
        ? noteFingerprint(previous)
        : undefined);
    writing++;
    let written = note;
    pendingWrite = pendingWrite.catch(() => {}).then(async () => {
      const baseHash = await base;
      const branch = branches.get(previous);
      const parent = branch || previous;
      if (branch) written = {...branch, ...fields, edit: note.edit, html: undefined};
      await db.transaction("rw", db.notes, db.noteHistory, async () => {
        const saved = await db.notes.get([note.owner, parent.source_key]);
        // The shared row may have changed before the live query reached us.
        // Fork this input and redirect any keystrokes already queued behind it.
        if (saved && !sameContent(saved, parent) && (saved.edit !== parent.edit || (!parent.edit && (saved.version !== parent.version || saved.revision !== parent.revision))) &&
            !sameContent(saved, written)) {
          await checkpoint(written, true);
          written = {...copyNote(written, "local copy", list()), edit: note.edit};
          await db.notes.add(written);
          return;
        }
        if (saved && !sameContent(saved, written) &&
            (!saved.dirty || checkpointSource !== saved.source_key || Date.now() - lastCheckpoint > 1500 ||
             Math.abs((saved.markdown || "").length - (written.markdown || "").length) > 1 ||
             !("markdown" in fields))) {
          await checkpoint(saved);
          lastCheckpoint = Date.now();
          checkpointSource = saved.source_key;
        }
        if (saved && saved.edit === parent.edit) {
          written = {...written, version: saved.version, revision: saved.revision,
            conflict: saved.conflict, conflictHash: saved.conflictHash, unconfirmedHashes: saved.unconfirmedHashes,
            baseHash: saved.baseHash || (branch ? undefined : baseHash)};
        } else if (!branch) written = {...written, baseHash};
        await db.notes.put(written);
      });
      if (written.source_key !== note.source_key) branches.set(note, written);
    }).finally(() => { writing--; });
    pendingWrite
      .then(async () => {
        if (!isCurrentEdit(note)) return;
        const forked = written.source_key !== note.source_key;
        if (forked && editedMarkdownKey === note.source_key) editedMarkdownKey = written.source_key;
        setCurrent(written);
        setStatus(forked ? "Another window edited this note. Your edits are in a separate copy." : savedLocally);
        if (accountOwnsNotebook() && navigator.onLine)
          timer = setTimeout(() => {
            if (isCurrentEdit(written)) void syncNow();
          }, 900);
      })
      .catch((e) => { if (isCurrentEdit(note)) setStatus(e.message); });
  }
  createEffect(() => {
    if (!props.landing && expanded() && owner() !== "device" && navigator.onLine)
      untrack(() => void pull().catch((e) => setStatus(e.message)));
  });
  async function prepareNotebook(action: string) {
    const uid = owner();
    await pendingWrite;
    if (uid !== "device") {
      if (!navigator.onLine || uid !== auth()?.uid) throw Error("Reconnect to your notebook to " + action + ".");
      if (await syncNotebookCards(uid)) throw Error("Some notes could not be loaded. Please retry.");
    }
    if (owner() !== uid || (uid !== "device" && !accountOwnsNotebook())) throw Error("Your notebook account changed.");
    return uid;
  }
  async function searchNotes() {
    const uid = await prepareNotebook("search all notes");
    const notes = await db.notes.where("owner").equals(uid).toArray();
    const active = current();
    if (!active || uid !== owner()) throw Error("The notebook was closed.");
    const stored = notes.find(n => n.source_key === active.source_key);
    if (stored?.markdown !== active.markdown && (stored || active.version || active.dirty))
      throw Error("The open note changed. Reopen it before searching all notes.");
    return [stored || {...active, owner: uid}, ...notes.filter(n => n !== stored)];
  }
  async function replaceNotes(changes: NoteChange[]) {
    const uid = owner();
    await pendingWrite;
    const updated: Row[] = await saveReplacements(uid, changes);
    const active = updated.find(n => n.source_key === current()?.source_key);
    if (active && owner() === uid) setCurrent(active);
    const keys = updated.map(n => n.source_key);
    if (accountOwnsNotebook() && navigator.onLine)
      void flush(keys).catch(e => setStatus("Saved on this device. " + e.message));
    return updated;
  }
  async function renameTag(old: string, name: string) {
    const uid = await prepareNotebook("rename a tag across all notes");
    const keys = await renameNotebookTag(uid,old,name);
    if (current() && keys.includes(current()!.source_key)) {
      const renamed = await db.notes.get([uid,current()!.source_key]);
      if (renamed && current()?.source_key === renamed.source_key) setCurrent(renamed);
    }
    await refresh();
    const summary = "Renamed “" + old + "” to “" + name + "” in " + keys.length + (keys.length === 1 ? " note." : " notes.");
    if (uid === "device") return summary;
    try { await flush(keys); }
    catch (error) { return summary + " Saved on this device. " + (error as Error).message; }
    const saved = await db.notes.bulkGet(keys.map(key => [uid,key]));
    if (saved.some(note => note?.conflict)) return summary + " Open the conflicting notes to finish syncing.";
    return summary;
  }
  return (
    <>
      <Show when={props.landing} keyed>{target => <Portal mount={target}>
        <NotebookLanding
          app={app()}
          install={install}
          wizard={wizard}
          hidden={app() && (starting() || editing())}
          filters={filters}
          owner={owner()}
          settings={settings}
          localNotes={list()}
          renameTag={renameTag}
          open={note => {
            if (note && note.source_key === current()?.source_key) setFloating(undefined);
            else void openStored(note);
          }}
        />
      </Portal>}</Show>
      <Show when={editing() && owner()}>
        <NoteDialog
          hasLanding={!!props.landing}
          wizard={wizard}
          searchNotes={searchNotes}
          replaceNotes={replaceNotes}
          renameTag={renameTag}
          note={current()}
          notes={list()}
          status={status()}
          syncState={pendingSync()}
          retryAt={syncSchedule.deadline()}
          syncNow={syncNow}
          setStatus={setStatus}
          signed={owner() !== "device"}
          settings={settings}
          floating={floating()}
          float={float}
          app={app()}
          openFiles={openFiles}
          install={install}
          expanded={app() || expanded()}
          expand={expand}
          close={close}
          open={open}
          update={update}
          tidyFootnotes={tidyFootnotes}
          save={save}
          resetSampler={async () => {
            const defaults = samplerDefaults(current()?.source_key);
            if (!defaults ||
                !confirm("Reset the sampler to its original title and text and clear its tags and linked sources?")) return;
            updateFields({title: defaults.title, markdown: defaults.markdown, tags: [], attachments: []});
            await save(true);
          }}
          owner={owner()} recover={recover}
          resolveVersion={resolveVersion}
          backlinks={back()}
          more={more()}
          loadMore={() =>
            pull(offset() + 12).catch((e) => setStatus(e.message))
          }
          remove={async () => {
            const note = current();
            if (!note || !confirm("Delete this note?")) return;
            editedMarkdownKey = undefined;
            clearTimeout(timer);
            await pendingWrite;
            if (!isCurrentEdit(note)) return;
            const uid = owner();
            await navigator.locks.request(
              "islamdb-notes-" + uid,
              async () => {
                const saved = (await db.notes.get([uid, note.source_key])) || note;
                if (uid !== owner() || !isCurrentEdit(note) || saved.edit !== note.edit ||
                    !sameContent(saved, note) || (uid !== "device" && !accountOwnsNotebook()))
                  throw Error("This note changed. Review it before deleting.");
                if (accountOwnsNotebook()) {
                  const media = new Set<string>(saved.removed_media);
                  for (const id of mediaIds(saved.markdown || "")) media.add(id);
                  if (saved.version) await json("/study/notes", "DELETE", {...saved, removed_media: [...media]});
                  else for (const id of media) await notebookResponse("/notebook/media/" + encodeURIComponent(id), "DELETE");
                }
                await db.transaction("rw", db.notes, db.noteHistory, async () => {
                  const latest = await db.notes.get([uid, note.source_key]);
                  if (latest && (latest.edit !== saved.edit || !sameContent(latest, saved)))
                    throw Error("A newer edit was kept on this device.");
                  await versionsOf(uid, note.source_key).delete();
                  await db.notes.delete([uid, note.source_key]);
                });
              },
            );
            if (isCurrentEdit(note)) close();
          }}
        />
      </Show>
      <Show when={app()}>
        <Show when={settings.draft()}>
          <NotebookSettingsPanel settings={settings} wizard={wizard} signed={accountOwnsNotebook()}
            connected={install.ready()} openFiles={openFiles} />
        </Show>
        <MarkdownFiles ready={!starting()} theme={settings.active().theme} textSize={settings.size()} guide={fileGuide()} dismiss={() => setFileGuide(false)} />
      </Show>
      <Show when={!starting() && floating() !== "minimized" && wizard.visible()}>
        <DriveWizard setup={wizard.setup()!} close={wizard.dismiss} />
      </Show>
    </>
  );
}

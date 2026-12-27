import { isNotebookApp } from "../../shared/notebook-path";
import { lastNote, rememberNote, useNotebookLinks } from "./notebook-app";
import { Portal } from "solid-js/web";
import type { FloatingMode, NoteRequest } from "./note-host";
import { samplerDefaults } from "./sampler-defaults";
import { defaultNotebookTheme, normalizeNotebookTheme } from "../../../../shared/notebook-theme";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { linksToNote, normalizeNoteTitle } from "../../../../shared/notebook-links";
import { renderNoteFragment } from "./note-renderer";
import { mediaIds } from "../../../../shared/notebook-media";
import { currentUser, signedInUser } from "../account/google-sign-in";
import { noteFootnoteChanges, applyFootnoteChanges } from "./note-footnotes";
import { noteFingerprint } from "./note-version";
import type { NoteChange } from "./note-search";
import { renameNotebookTag } from "./note-tag-rename";
import { cacheNotes, saveReplacements, startDeviceNotebook, syncNotebookCards } from "./notebook-cache";
import { NotebookLanding } from "./notebook-landing";
import { NoteDialog } from "./note-dialog";

import { devicePreferences, readPreferences } from "../settings/preferences";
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
    request?: NoteRequest;
    consume: () => void;
    active: (value: false | "visible" | "minimized") => void;
    remember: (owner: string, key?: string, mode?: FloatingMode, note?: Row) => void;
  },
) {
  const loc = useLocation();
  const app = () => isNotebookApp(loc.pathname);
  if (app()) useNotebookLinks();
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
            await db.notes.put(note);
          } else if (remote) {
            const fingerprint = await noteFingerprint(remote);
            const localFingerprint = await noteFingerprint(note);
            if (!stillOpen()) return;
            if (fingerprint === localFingerprint) {
              note = { ...remote, owner: uid, dirty: false };
              await db.notes.put(note);
            } else if (
              fingerprint === note.baseHash ||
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
              await db.notes.put(note);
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
  const [theme, setTheme] = createSignal<string>(defaultNotebookTheme);
  const [owner, setOwner] = createSignal(""),
    [list, setList] = createSignal<Row[]>([]),
    [current, setCurrent] = createSignal<Row>(),
    [status, setStatus] = createSignal(""),
    [offset, setOffset] = createSignal(0),
    [more, setMore] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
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
      .subscribe({next: notes => setList(notes), error: err => setStatus(String(err))});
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
    const r = await json("/study/notes?offset=" + page);
    await cacheNotes(owner(), r.notes);
    setOffset(page);
    setMore(r.hasMore);
    await refresh();
  }
  function isCurrentEdit(draft: Row) {
    const active = current();
    return !!active && active.source_key === draft.source_key && active.edit === draft.edit;
  }
  function isSynced(draft: Row) {
    return isCurrentEdit(draft) && !current()?.dirty && !current()?.conflict;
  }
  async function uploadDraft(draft: Row): Promise<Row | undefined> {
    const put = (base: Row) => {
      if (auth()?.uid !== draft.owner) throw Error("Your notebook account changed.");
      return json("/study/notes", "PUT", {
        ...draft,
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
      } else if (
        remoteHash &&
        remoteHash === draft.baseHash &&
        (draft.version !== remote.version ||
          draft.revision !== remote.revision)
      ) {
        return (await put(remote)).note;
      } else {
        await db.notes.update([draft.owner, draft.source_key], {
          conflict: true,
        });
        if (owner() === draft.owner && current()?.source_key === draft.source_key)
          setCurrent((c) => ({ ...c!, conflict: true }));
        return;
      }
    }
  }
  async function flush(keys?: string[]) {
    const uid = owner();
    if (!accountOwnsNotebook()) return;
    await navigator.locks.request("islamdb-notes-" + uid, async () => {
      const drafts = keys
        ? await db.notes.bulkGet(keys.map(key => [uid, key]))
        : await db.notes.where("owner").equals(uid).toArray();
      for (const draft of drafts) {
        if (uid !== owner() || !accountOwnsNotebook()) return;
        if (
          !draft ||
          draft.conflict ||
          !draft.dirty ||
          !(draft.title?.trim() || draft.markdown?.trim())
        )
          continue;
        const note = await uploadDraft(draft).catch((e: any) => {
          // Validation failures belong to one draft. Keep retrying the others.
          const validation = e.status === 400 || e.status === 422 ||
            (e.status === 409 && /already have a note with this title/i.test(e.message));
          if (keys || !validation) throw e;
          if (isCurrentEdit(draft)) setStatus(e.message);
        });
        if (!note) continue;
        const baseHash = await noteFingerprint(note);
        await db.transaction("rw", db.notes, async () => {
          const key: [string, string] = [uid, draft.source_key];
          const latest = await db.notes.get(key);
          if (!latest) return;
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
  async function keepBoth() {
    const local = current();
    if (!local?.conflict) return;
    try {
      const { note: remote } = await json(
        "/study/notes?source=" + encodeURIComponent(local.source_key),
      );
      const copy = {
        ...local,
        source_key: "general:" + crypto.randomUUID(),
        source_title: "General note",
        source_url: "/notebook",
        title: (local.title || "Note") + " (local copy)",
        revision: undefined,
        version: 0,
        edit: crypto.randomUUID(),
        dirty: true,
        conflict: false,
      };
      await db.transaction("rw", db.notes, async () => {
        await db.notes.put(copy);
        if (remote) await db.notes.put({ ...remote, owner: owner() });
        else await db.notes.delete([owner(), local.source_key]);
      });
      open(copy);
      await refresh();
      await flush([copy.source_key]);
      setStatus("Local copy saved.");
    } catch (e: any) {
      setStatus(e.message);
    }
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
        const pending = {
          ...draft,
          owner: owner(),
          dirty: true,
          edit: crypto.randomUUID(),
        };
        draft = pending;
        setCurrent(pending);
        await db.notes.put(pending);
      }
      savedOnDevice = true;
      await refresh();
      if (!isCurrentEdit(draft)) return false;
      setStatus("Saved on this device.");
      if (accountOwnsNotebook() && navigator.onLine) {
        clearTimeout(timer);
        await flush([draft.source_key]);
        if (!isSynced(draft)) return false;
        setStatus("Synced to your notebook.");
      }
      return true;
    } catch (e: any) {
      if (draft && !isCurrentEdit(draft)) return false;
      setStatus((savedOnDevice ? "Saved on this device. " : "Could not save on this device. ") + e.message);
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
      void syncPendingNote().catch(e => setStatus(e.message));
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
        if (note?.version) await cacheNotes(uid, [note]);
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
    let themeRequest = 0;
    function refreshTheme() {
      const request = ++themeRequest;
      const uid = auth()?.uid;
      setTheme(normalizeNotebookTheme(devicePreferences().notebook?.theme));
      if (uid && navigator.onLine)
        void readPreferences()
          .then((settings) => {
            if (request === themeRequest && uid === auth()?.uid)
              setTheme(normalizeNotebookTheme(settings.notebook?.theme));
          })
          .catch(() => {});
    }
    function settingsChanged(event: StorageEvent) {
      if (event.key === "islamdb-reader-preferences") refreshTheme();
    }
    refreshTheme();
    window.addEventListener("storage", settingsChanged);
    onCleanup(() => {
      ++themeRequest;
      window.removeEventListener("storage", settingsChanged);
    });
    const retry = () => {
      refreshTheme();
      flush().catch((e) => setStatus(e.message));
    };
    window.addEventListener("online", retry);
    onCleanup(() => window.removeEventListener("online", retry));
    (async () => {
      if (props.landing && auth() && navigator.onLine)
        await currentUser().catch(() => null);
      if (!auth()) await startDeviceNotebook();
      const uid = auth()?.uid || "device";
      setOwner(uid);
      const generation = routeGeneration;
      await refresh();
      // A note link starts editing before its lookup. Other query parameters
      // should not keep a normal app launch from restoring the last note.
      if (app() && uid === owner() && generation === routeGeneration && !editing()) {
        const previous = lastNote(uid, list());
        // The initial snapshot is already local. Refresh the selected note in
        // the background without waiting on Drive before showing the editor.
        void openStored(previous).catch(e => { setStarting(false); setStatus(e.message); });
      } else setStarting(false);

      if (accountOwnsNotebook() && navigator.onLine && list().some((note) => note.dirty))
        await flush();
    })().catch(e => { setStarting(false); setStatus(e.message); });
  });
  createEffect(() => {
    const request = props.request;
    const search = !request && props.landing && loc.search && location.search;
    if (!owner() || (!request && !search)) return;
    untrack(() => {
      const selection = selectRoute(request);
      const generation = routeGeneration;
      void selection.catch(e => {
        if (generation !== routeGeneration) return;
        if (request?.restore) {
          // A failed lookup is retryable. Only a confirmed missing note is removed.
          if (!current()) props.remember(owner(), request.source.source_key, "minimized");
          return;
        }
        setStatus(e.message);
        setEditing(true);
      }).finally(() => {
        if (request && props.request === request) props.consume();
      });
    });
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
    const edited = app() && owner() === "device" ? new Date().toISOString() : undefined;
    const note: Row = {
      ...previous,
      ...(edited && {created_at: previous.created_at || edited, updated_at: edited}),
      ...(removed.size && {removed_media: [...removed]}),
      ...("markdown" in fields && { html: undefined }),
      ...("attachments" in fields && {
        links_explicit: true,
        links_edited: true,
        attachment_edit: true,
      }),
      ...fields,
      owner: owner(),
      dirty: true,
      edit: crypto.randomUUID(),
    };
    setCurrent(note);
    setStatus("Saving on this device…");
    clearTimeout(timer);
    const base =
      previous.baseHash ||
      (!previous.dirty && previous.version
        ? noteFingerprint(previous)
        : undefined);
    pendingWrite = pendingWrite
      .catch(() => {})
      .then(async () => {
        const baseHash = await base;
        await db.transaction("rw", db.notes, async () => {
          const saved = await db.notes.get([note.owner, note.source_key]);
          // A save response may have landed between this input event and its
          // IndexedDB write. Only inherit a revision from our own edit chain.
          const ownSave =
            previous.edit &&
            (saved?.acknowledgedEdit === previous.edit ||
              saved?.edit === previous.edit);
          await db.notes.put(
            ownSave
              ? {
                  ...note,
                  version: saved!.version,
                  revision: saved!.revision,
                  baseHash: saved!.baseHash || baseHash,
                }
              : {
                  ...note,
                  baseHash:
                    baseHash ||
                    (saved?.version === note.version &&
                    saved?.revision === note.revision
                      ? saved?.baseHash
                      : undefined),
                },
          );
        });
      });
    pendingWrite
      .then(async () => {
        if (!isCurrentEdit(note)) return;
        setStatus("Saved on this device.");
        if (accountOwnsNotebook() && navigator.onLine)
          timer = setTimeout(
            () =>
              flush([note.source_key])
                .then(() => {
                  if (isSynced(note))
                    setStatus("Synced to your notebook.");
                })
                .catch((e) => {
                  if (isCurrentEdit(note))
                    setStatus("Saved on this device. " + e.message);
                }),
            900,
          );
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
          hidden={app() && (starting() || editing())}
          filters={filters}
          owner={owner()}
          theme={theme()}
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
          searchNotes={searchNotes}
          replaceNotes={replaceNotes}
          renameTag={renameTag}
          note={current()}
          notes={list()}
          status={status()}
          setStatus={setStatus}
          signed={owner() !== "device"}
          theme={theme()}
          setTheme={setTheme}
          floating={floating()}
          float={float}
          app={app()}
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
          keepBoth={keepBoth}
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
            await navigator.locks.request(
              "islamdb-notes-" + owner(),
              async () => {
                const saved =
                  (await db.notes.get([owner(), note.source_key])) || note;
                if (accountOwnsNotebook()) {
                  const media = new Set<string>(saved.removed_media);
                  for (const id of mediaIds(saved.markdown || "")) media.add(id);
                  if (saved.version) await json("/study/notes", "DELETE", {...saved, removed_media: [...media]});
                  else for (const id of media) await notebookResponse("/notebook/media/" + encodeURIComponent(id), "DELETE");
                }
                await db.notes.delete([owner(), note.source_key]);
              },
            );
            close();
          }}
        />
      </Show>
    </>
  );
}

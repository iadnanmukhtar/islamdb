import { SignInButton } from "../account/sign-in-button";
import { Icon } from "../../shell/unlocked-shell";
import {printReading} from "../reader/print-reading";
import { devicePreferences } from "../settings/preferences";
import {
  For,
  Show,
  onMount,
  onCleanup,
  createSignal,
  untrack,
  createEffect,
} from "solid-js";
import { useLocation } from "@solidjs/router";
import { auth, db, json, type Row } from "../../shared/data";
import { LinkedText, isCitation } from "../../shared/text";
export default function Notebook() {
  const loc = useLocation();
  let noteBody!: HTMLDivElement;
  const [theme,setTheme]=createSignal("note");
  const [owner, setOwner] = createSignal(""),
    [list, setList] = createSignal<Row[]>([]),
    [current, setCurrent] = createSignal<Row>(),
    [status, setStatus] = createSignal(""),
    [tag, setTag] = createSignal(""),
    [offset, setOffset] = createSignal(0),
    [more, setMore] = createSignal(false);
  const [editing, setEditing] = createSignal(!!loc.search),
    [search, setSearch] = createSignal("");
  const [back, setBack] = createSignal<Row[]>([]);
  const title = () => current()?.title || "",
    markdown = () => current()?.markdown || "";
  async function refresh() {
    setList(await db.notes.where("owner").equals(owner()).toArray());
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
    if (!auth()) return;
    const r = await json("/study/notes?offset=" + page);
    await db.transaction("rw", db.notes, async () => {
      for (const n of r.notes) {
        const old = await db.notes.get([owner(), n.source_key]);
        if (!old?.dirty && (!old || old.version <= n.version))
          await db.notes.put({ ...n, owner: owner() });
      }
    });
    setOffset(page);
    setMore(r.hasMore);
    await refresh();
  }
  async function flush() {
    if (!auth() || auth()?.uid !== owner()) return;
    await navigator.locks.request("islamdb-notes-" + owner(), async () => {
      for (const draft of await db.notes
        .where("owner")
        .equals(owner())
        .toArray()) {
        if (
          draft.conflict ||
          !draft.dirty ||
          !(draft.title?.trim() || draft.markdown?.trim())
        )
          continue;
        let note: Row;
        try {
          ({ note } = await json("/study/notes", "PUT", draft));
        } catch (e: any) {
          if (e.status !== 409) throw e;
          await db.notes.update([owner(), draft.source_key], {
            conflict: true,
          });
          if (current()?.source_key === draft.source_key)
            setCurrent((c) => ({ ...c!, conflict: true }));
          continue;
        }
        await db.transaction("rw", db.notes, async () => {
          const key: [string, string] = [owner(), draft.source_key];
          const latest = await db.notes.get(key);
          if (!latest) return;
          const updated =
            latest.edit === draft.edit
              ? { ...note, owner: owner(), dirty: false }
              : { ...latest, version: note.version, revision: note.revision };
          await db.notes.put(updated);
          if (current()?.source_key === draft.source_key)
            setCurrent((c) => ({
              ...c!,
              version: note.version,
              revision: note.revision,
            }));
        });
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
      setCurrent(copy);
      await refresh();
      await flush();
      setStatus("Local copy saved.");
    } catch (e: any) {
      setStatus(e.message);
    }
  }
  async function save() {
    try {
      const draft = current();
      if (!draft || !(draft.title?.trim() || draft.markdown.trim())) return;
      await db.notes.put({
        ...draft,
        owner: owner(),
        dirty: true,
        edit: crypto.randomUUID(),
      });
      await refresh();
      setStatus("Saved on this device.");
      if (auth() && navigator.onLine) {
        await flush();
        setStatus("Synced to your notebook.");
      }
    } catch (e: any) {
      setStatus("Local draft retained. " + e.message);
    }
  }
  async function selectRoute() {
    const q = new URLSearchParams(loc.search);
    const cite = q.get("cite"),
      name = q.get("title");
    if (cite && isCitation(cite)) blank("![[" + cite.replace(/^\//, "") + "]]");
    else if (name) {
      let n = list().find((n) => n.title === name);
      if (!n && auth()) {
        const r = await json("/study/notes?q=" + encodeURIComponent(name));
        n = r.notes.find((v: Row) => v.title === name);
      }
      if (n) setCurrent(n);
      else blank("", name);
    } else if (!current()) blank();
  }
  onMount(() => {
    setTheme(devicePreferences().notebook?.theme || "note");
    const retry = () => {
      flush().catch((e) => setStatus(e.message));
    };
    window.addEventListener("online", retry);
    onCleanup(() => window.removeEventListener("online", retry));
    (async () => {
      setOwner(auth()?.uid || "device");
      await refresh();
      await selectRoute();
      if (auth() && navigator.onLine) {
        await flush();
        await pull();
        await selectRoute();
      }
    })().catch((e) => setStatus(e.message));
  });
  createEffect(() => {
    loc.search;
    if (owner())
      untrack(() => void selectRoute().catch((e) => setStatus(e.message)));
  });
  createEffect(() => {
    const name = title().trim();
    const fallback = list().filter(
      (n) => name && n.markdown?.includes("[[" + name + "]]"),
    );
    setBack(fallback);
    let active = true;
    onCleanup(() => {
      active = false;
    });
    if (name && auth() && navigator.onLine)
      json("/study/notes?q=" + encodeURIComponent("[[" + name + "]]"))
        .then((r) => {
          if (active)
            setBack([
              ...new Map(
                [...fallback, ...r.notes].map((n) => [n.source_key, n]),
              ).values(),
            ]);
        })
        .catch(() => {});
  });
  let timer: ReturnType<typeof setTimeout>;
  onCleanup(() => clearTimeout(timer));
  function update(field: string, value: any) {
    const note = {
      ...current()!,
      [field]: value,
      owner: owner(),
      dirty: true,
      edit: crypto.randomUUID(),
    };
    setCurrent(note);
    setStatus("Saving on this device…");
    clearTimeout(timer);
    db.notes
      .put(note)
      .then(async () => {
        if (current()?.edit !== note.edit) return;
        setStatus("Saved on this device.");
        if (auth() && navigator.onLine)
          timer = setTimeout(
            () =>
              flush()
                .then(() => setStatus("Synced to your notebook."))
                .catch((e) => setStatus("Local draft retained. " + e.message)),
            900,
          );
      })
      .catch((e) => setStatus(e.message));
  }
  return (
    <>
      <main class="notebook-layout row g-0" data-note-theme={theme()}>
        <section class="notebook-content col-lg">
          <div class="notebook-title-bar d-flex justify-content-between align-items-center">
            <h1>My Notebook</h1>
            <button
              onClick={() => {
                blank();
                setEditing(true);
              }}
            >
              <Icon name="plus" /> New note
            </button>
          </div>
          <Show when={owner() === "device"}>
            <p>
              <SignInButton>Sign in</SignInButton> to sync your notebook.
            </p>
          </Show>
          <p>
            Tip: In addition to creating a general note, you can take notes on
            hadith, Quran verses, and tafsir using the note icon beside the
            content.
          </p>
          <input
            class="notebook-search"
            placeholder="Search all notes by source or text"
            aria-label="Search notes"
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
          <Show when={!editing()}>
            <button
              class="notebook-general-note"
              onClick={() => {
                blank();
                setEditing(true);
              }}
            >
              General note<p>Create a new note</p>
            </button>
            <For
              each={list().filter(
                (n) =>
                  (!tag() || n.tags?.includes(tag())) &&
                  [n.title, n.markdown, n.source_title]
                    .join(" ")
                    .toLowerCase()
                    .includes(search().toLowerCase()),
              )}
            >
              {(n) => (
                <button
                  class="note-row"
                  onClick={() => {
                    setCurrent(n);
                    setEditing(true);
                  }}
                >
                  {n.title || n.source_title}
                </button>
              )}
            </For>
          </Show>
          <Show when={editing()}>
            <button onClick={() => setEditing(false)}>All notes</button>
          </Show>

          <section>
            <Show when={current() && editing()}>
              <label>
                Title
                <input
                  value={title()}
                  onInput={(e) => update("title", e.currentTarget.value)}
                />
              </label>
              <label>
                Markdown
                <textarea
                  rows="9"
                  value={markdown()}
                  onInput={(e) => update("markdown", e.currentTarget.value)}
                  placeholder="Link [[a note]] or embed ![[quran:2:255]]"
                />
              </label>
              <label>
                Tags
                <input
                  value={current()?.tags?.join(", ")}
                  onChange={(e) =>
                    update(
                      "tags",
                      e.currentTarget.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    )
                  }
                />
              </label>
              <button onClick={save}>Save note</button>
              <Show
                when={current()?.conflict}
                fallback={<p role="status">{status()}</p>}
              >
                <p role="alert">
                  This note changed elsewhere. Your edits are saved on this
                  device.
                </p>
                <button onClick={keepBoth}>Keep both versions</button>
              </Show>
              <Show when={owner() === "device"}>
                <p>
                  Notes stay in this browser. <SignInButton>Sign in</SignInButton> to
                  open your synced notebook.
                </p>
              </Show>
              <button onClick={()=>void printReading(noteBody,title())}>Print note</button>
              <div ref={noteBody}><LinkedText text={markdown()} /></div>
              <Show when={back().length}>
                <h2>Backlinks</h2>
                <For each={back()}>
                  {(n) => (
                    <button
                      onClick={() => {
                        setCurrent(n);
                        setEditing(true);
                      }}
                    >
                      {n.title || n.source_title}
                    </button>
                  )}
                </For>
              </Show>
            </Show>
          </section>
        </section>
          <aside class="col-lg-3">
            <label>
              Filter by tag
              <input
                value={tag()}
                onInput={(e) => setTag(e.currentTarget.value)}
              />
            </label>
            <For each={list().filter((n) => !tag() || n.tags?.includes(tag()))}>
              {(n) => (
                <button
                  onClick={() => {
                    setCurrent(n);
                    setEditing(true);
                  }}
                >
                  {n.title || n.source_title}
                </button>
              )}
            </For>
            <Show when={more()}>
              <button
                onClick={() =>
                  pull(offset() + 12).catch((e) => setStatus(e.message))
                }
              >
                Load more notes
              </button>
            </Show>
          </aside>
      </main>
    </>
  );
}

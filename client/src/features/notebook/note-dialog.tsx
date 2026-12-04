import { hydrateNoteMedia } from "./note-media";
import { FormattedBody } from "../../shared/formatted-body";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
  untrack,
} from "solid-js";
import { NoteBodyEditor, previewCaret, type NoteCaret, type NoteEditor } from "./note-body-editor";
import { LinkedNotes } from "./note-links";
import { NoteRailSize } from "./note-rail-size";
import { NumberedNoteBody } from "./note-lines";
import { noteOutline, type NoteHeading } from "./note-outline";
import { followCurrentHeading } from "../../shared/follow-current-heading";
import { DialogHeading } from "../../shared/dialog-heading";
import { IconButton } from "../../shared/icon-button";
import { Icon } from "../../shared/icon";
import type { Row } from "../../shared/data";
import { notebookJson as json } from "./notebook-request";
import { LinkedText } from "./note-renderer";
import { savePreference } from "../settings/preferences";
import { mountDrive } from "../settings/settings-drive-controls";
import { MarkdownToolbar } from "../../shared/markdown-toolbar";
const NoteFormatHelp = lazy(() => import("./note-format-help"));

const NoteBetaEditor = lazy(() => import("./note-beta-editor"));

type Props = {
  note?: Row;
  notes: Row[];
  backlinks: Row[];
  signed: boolean;
  theme: string;
  expanded: boolean;
  more: boolean;
  status: string;
  setTheme: (theme: string) => void;
  setStatus: (status: string) => void;
  update: (field: string, value: unknown) => void;
  open: (note?: Row) => void;
  expand: (value: boolean) => void;
  close: () => void;
  tidyFootnotes: () => void;
  save: () => Promise<boolean | undefined>;
  keepBoth: () => Promise<void>;
  remove: () => Promise<void>;
  loadMore: () => void;
};

export function NoteDialog(p: Props) {
  let dialog!: HTMLDialogElement,
    help!: HTMLDialogElement,
    paper!: HTMLElement,
    preview!: HTMLDivElement,
    modeSlot!: HTMLSpanElement;
  let mountedEditor: Pick<NonNullable<NoteEditor>, "format"> | undefined;
  const [helpOpen, setHelpOpen] = createSignal(false);
  const [beta, setBeta] = createSignal(false);
  const [betaRoot, setBetaRoot] = createSignal<HTMLElement>();
  let clickedCaret: NoteCaret | undefined;
  const [edit, setEdit] = createSignal(false),
    [locked, lock] = createSignal(false),
    [panel, setPanel] = createSignal(""),
    [tags, setTags] = createSignal(true),
    [editTags, setEditTags] = createSignal(false),
    [zoom, setZoom] = createSignal(100),
    [recent, setRecent] = createSignal(true),
    [outline, setOutline] = createSignal(true),
    [share, setShare] = createSignal(""),
    [working, setWorking] = createSignal(false),
    [reference, setReference] = createSignal(""),
    [rendered, setRendered] = createSignal("");
  const markdown = createMemo(() => String(p.note?.markdown || ""));
  const header = createMemo(() =>
    /^---\r?\n/.test(markdown())
      ? markdown().match(/^---\r?\n([\s\S]*?)^---(?:\r?\n|$)/m)
      : null,
  );
  const body = createMemo(() => markdown().slice(header()?.[0].length || 0));
  const noteTags = createMemo(() =>
    Array.from(
      new Set<string>(
        [
          ...(p.note?.tags || []),
          ...Array.from(
            body().matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu),
            (m) => m[1],
          ),
        ].map((t) => String(t).replace(/^#/, "")),
      ),
    ),
  );
  const changeBody = (text: string) =>
    p.update("markdown", (header()?.[0] || "") + text);
  const key = createMemo(() => p.note?.source_key);
  const [headingRows, setHeadings] = createSignal<NoteHeading[]>([]);
  const [activeHeading, setActiveHeading] = createSignal<HTMLElement>();
  let navigation: ReturnType<typeof noteOutline> | undefined;
  createEffect(() => {
    const editing = edit();
    const live = beta() ? betaRoot() : undefined;
    key();
    let disposed = false;
    queueMicrotask(() => {
      if (disposed || !paper) return;
      const root = editing
        ? live ?? paper.querySelector<HTMLElement>(".community-rich-input")
        : preview;
      setHeadings([]);
      if (root)
        navigation = noteOutline(
          root,
          paper,
          !editing,
          setHeadings,
          setActiveHeading,
        );
    });
    onCleanup(() => {
      disposed = true;
      navigation?.dispose();
    });
  });

  createEffect(() => {
    key();
    untrack(() => {
      setEdit(!!p.note && (beta() || !p.note.markdown));
      lock(false);
      setPanel("");
      setEditTags(false);
      setShare("");
      setReference("");
      if (paper) paper.scrollTop = 0;
    });
  });
  createEffect(() => {
    const text = markdown(),
      source = key();
    setRendered(p.note?.html || "");
    if (p.note?.html || !source || !text || !p.signed || edit()) return;
    let active = true;
    const timer = setTimeout(() => {
      json("/notebook/preview", "POST", { markdown: text })
        .then((result) => {
          if (active) setRendered(result.html);
        })
        .catch(() => {});
    }, 100);
    onCleanup(() => {
      active = false;
      clearTimeout(timer);
    });
  });
  onMount(() => {
    setBeta(localStorage.getItem("notebook-beta-editor") === "true");
    if (beta() && p.note) setEdit(true);
    dialog.showModal();
    const media = hydrateNoteMedia(dialog);
    void media.ready.catch(() => {});
    onCleanup(media.destroy);
  });
  const searchNotes = async (q: string) =>
    p.signed && navigator.onLine
      ? json("/notebook/links?q=" + encodeURIComponent(q))
      : {
          notes: p.notes
            .filter((n) =>
              n.title?.toLowerCase().includes(q.toLowerCase()),
            )
            .map((n) => ({ title: n.title })),
        };
  function leaveEditor() {
    p.tidyFootnotes();
    setEdit(false);
  }
  function switchEditor() {
    p.tidyFootnotes();
    const next = !beta();
    localStorage.setItem("notebook-beta-editor", String(next));
    setBeta(next);
    setEdit(true);
  }
  function toggle(which: string) {
    setPanel(panel() === which ? "" : which);
  }
  async function run(action: () => Promise<unknown>) {
    if (working()) return;
    setWorking(true);
    try {
      await action();
    } catch (e) {
      p.setStatus((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  async function sharing(method: string) {
    const source = key();
    if (method === "POST" && !(await p.save())) return;
    const result = await json(
      "/notebook/share" +
        (method === "GET" ? "?source=" + encodeURIComponent(source) : ""),
      method,
      method === "GET" ? undefined : { source_key: source },
    );
    if (key() === source)
      setShare(
        result.token
          ? new URL(
              "/notebook/shared/" + encodeURIComponent(result.token),
              location.origin,
            ).href
          : "",
      );
  }
  async function download() {
    const text = p.signed
      ? (await json("/notebook/download", "POST", p.note)).markdown
      : markdown();
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/markdown;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = (p.note?.title || "Note") + ".md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function onPreviewClick(e: MouseEvent) {
    const target = e.target as Element,
      wiki = target.closest<HTMLElement>("[data-notebook-wiki]");
    if (wiki) {
      e.preventDefault();
      const title =
        wiki.dataset.notebookWiki || wiki.textContent || "";
      void run(async () => {
        const source = key();
        const result = await json(
          "/notebook/links?title=" + encodeURIComponent(title),
        );
        if (source === key() && result.note) p.open(result.note);
      });
      return;
    }
    const ref = target.closest<HTMLElement>(
      "[data-notebook-reference]",
    )?.dataset.notebookReference;
    if (ref && !locked()) {
      const source = key(),
        original = markdown();
      void run(async () => {
        if (!(await p.save()) || source !== key()) return;
        const r = await json("/notebook/expand", "POST", {
          ...p.note,
          reference: ref,
        });
        if (source === key() && original === markdown())
          p.open(r.note);
      });
      return;
    }
    if (
      !locked() &&
      !target.closest("a,button,summary,input") &&
      !window.getSelection()?.toString()
    ) {
      clickedCaret = previewCaret(body(), preview, e);
      setEdit(true);
    }
  }
  const NoteMetadataActions = () => (
    <>
      <button
        data-note-edit-control
        aria-expanded={panel() === "links"}
        onClick={() => toggle("links")}
      >
        Links <Icon name="chevron-down" />
      </button>
      <Show when={p.note?.driveFileUrl}>
        <a href={p.note?.driveFileUrl} target="_blank" rel="noopener"
          aria-label="Open note in Google Drive">Google Drive</a>
      </Show>
      <button
        data-note-edit-control
        aria-label="Show frontmatter"
        aria-expanded={panel() === "fm"}
        onClick={() => toggle("fm")}
      >
        FM
      </button>
    </>
  );
  return (
    <dialog
      ref={dialog}
      class="ui-dialog notebook-note-dialog ux-system"
      classList={{ "notebook-expanded": p.expanded }}
      data-note-theme={p.theme}
      aria-label="Personal note"
      onFocusOut={(e) => {
        const surface = ".notebook-edit-body,.community-writer-format,.notebook-find-dialog,.notebook-mode-slot";
        if (edit() && e.target instanceof Element && e.target.closest(surface) &&
          !(e.relatedTarget instanceof Element && e.relatedTarget.closest(surface))) p.tidyFootnotes();
      }}
      onClick={(e) => {
        if (!edit() || beta() || !(e.target instanceof Element) || !dialog.contains(e.target)) return;
        // A preview click enters the editor. Its bubbling click must not close it again.
        const editingSurface = e.target.closest([
          ".notebook-edit-body", ".notebook-note-preview", ".notebook-note-title input",
          ".notebook-note-title button", ".community-writer-format", ".notebook-mode-slot",
          ".reading-footnote-preview", ".notebook-help", ".notebook-frontmatter",
          ".notebook-note-panel", ".notebook-note-tags", ".notebook-zoom",
          "[data-note-edit-control]",
        ].join(","));
        if (!editingSurface) leaveEditor();
      }}
      onCancel={(e) => {
        e.preventDefault();
        p.expanded ? p.expand(false) : p.close();
      }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          if (!locked()) void p.save();
        }
      }}
    >
      <DialogHeading
        onClose={p.close}
        customHeading={
          <>
            <h2 class="notebook-note-title">
              <Icon name="sticky" />
              <Show when={edit() && p.note} fallback={
                <button dir="auto" disabled={locked() || !p.note} title={p.note?.title}
                  onClick={() => {
                    setEdit(true);
                    dialog.querySelector<HTMLInputElement>(".notebook-title-input")?.focus();
                  }}>
                  {p.note?.title || "Untitled note"}
                </button>
              }>
                <input class="notebook-title-input" aria-label="Title" dir="auto"
                  placeholder="Note title" maxlength="500" value={p.note?.title || ""}
                  onInput={(e) => p.update("title", e.currentTarget.value)} />
              </Show>
            </h2>
            <div class="notebook-note-tools">
              <Show when={edit()}><NoteMetadataActions /></Show>
              <IconButton
                label="Choose note background"
                icon="palette"
                aria-expanded={panel() === "theme"}
                onClick={() => toggle("theme")}
              />
              <Show when={p.signed && p.note}>
                <IconButton
                  label="Share note"
                  icon="share"
                  disabled={working()}
                  onClick={() => {
                    toggle("share");
                    if (panel() === "share") void run(() => sharing("GET"));
                  }}
                />
              </Show>
              <IconButton
                label={locked() ? "Unlock note" : "Lock note"}
                icon={locked() ? "lock" : "unlock"}
                aria-pressed={locked()}
                onClick={() => {
                  leaveEditor();
                  lock(!locked());
                  setEditTags(false);
                  setPanel("");
                }}
              />
              <IconButton
                data-note-edit-control
                label="Print / Save as PDF"
                icon="printer"
                disabled={!p.note || working()}
                onClick={() => void run(async () => {
                  const source = key(), text = markdown(), note = p.note!;
                  const { printNote } = await import("./note-print");
                  await printNote(note, text, () => dialog.open && key() === source);
                })}
              />
              <IconButton
                data-note-edit-control
                label={p.expanded ? "Exit full screen" : "Expand note"}
                icon={p.expanded ? "fullscreen-exit" : "arrows-fullscreen"}
                aria-pressed={p.expanded}
                disabled={!p.note}
                onClick={() => p.expand(!p.expanded)}
              />
            </div>
          </>
        }
      />
      <Show when={panel() === "theme"}>
        <div
          class="notebook-note-panel settings-themes"
          aria-label="Note background"
        >
          <For each={["note", "paper", "calm", "focus", "sage", "quiet"]}>
            {(theme) => (
              <button
                data-note-theme={theme}
                aria-pressed={p.theme === theme}
                onClick={() =>
                  void run(async () => {
                    await savePreference("notebook", "theme", theme);
                    p.setTheme(theme);
                    setPanel("");
                  })
                }
              >
                {theme}
              </button>
            )}
          </For>
        </div>
      </Show>
      <Show when={panel() === "share"}>
        <section class="notebook-note-panel">
          <p>
            Anyone with the link can read your latest saved note and see your
            name and profile image.
          </p>
          <Show
            when={share()}
            fallback={
              <button
                class="ux-secondary-action"
                disabled={working()}
                onClick={() => void run(() => sharing("POST"))}
              >
                Create public link
              </button>
            }
          >
            <input
              class="form-control"
              aria-label="Public read-only link"
              readOnly
              value={share()}
            />
            <button
              onClick={() =>
                void run(async () => {
                  await navigator.clipboard.writeText(share());
                  p.setStatus("Link copied.");
                })
              }
            >
              Copy link
            </button>
            <a href={share()} target="_blank" rel="noopener">
              Open link
            </a>
            <button
              disabled={working()}
              onClick={() => void run(() => sharing("DELETE"))}
            >
              Stop sharing
            </button>
          </Show>
          <button
            onClick={() =>
              void run(async () => {
                if (await p.save())
                  location.assign(
                    "/community/write?source=" + encodeURIComponent(key()),
                  );
              })
            }
          >
            Create a Community post
          </button>
        </section>
      </Show>
      <div class="notebook-note-workspace">
        <Show when={p.expanded}>
          <aside
            class="notebook-note-rail ux-menu-list"
            classList={{ "notebook-rail-closed": !recent() }}
          >
            <button
              class="notebook-rail-heading"
              aria-label="Recent notes"
              aria-expanded={recent()}
              onClick={() => setRecent(!recent())}
            >
              <Icon name={recent() ? "chevron-left" : "chevron-right"} />
              <span>Recent notes</span>
            </button>
            <Show when={recent()}>
              <button class="ux-secondary-action" data-note-edit-control onClick={() => p.open()}>
                <Icon name="plus" /> New note
              </button>
              <For
                each={[...p.notes].sort((a, b) =>
                  String(b.updated_at || "").localeCompare(
                    String(a.updated_at || ""),
                  ),
                )}
              >
                {(n) => (
                  <button
                    class="dropdown-item notebook-rail-item"
                    aria-current={n.source_key === key() ? "page" : undefined}
                    onClick={() => p.open(n)}
                  >
                    <Icon name="sticky" /> {n.title || n.source_title}
                  </button>
                )}
              </For>
              <Show when={p.more}>
                <button onClick={p.loadMore}>More notes</button>
              </Show>
              <NoteRailSize side="recent" />
            </Show>
          </aside>
        </Show>
        <section
          ref={paper}
          class="notebook-note-paper"
          style={{ "--notebook-scale": String(zoom() / 100) }}
        >
          <Show
            when={p.note}
            fallback={<p role="status">{p.status || "Loading note…"}</p>}
          >
            <Show when={p.signed}>
              <NoteDrive />
            </Show>
            <Show when={p.signed && key() && !key().startsWith("general")}>
              <LinkedNotes
                source={p.note!}
                editingLinks={panel() === "links"}
                locked={locked()}
                open={p.open}
                report={p.setStatus}
              />
            </Show>
            <div class="notebook-note-meta">
              <Show when={edit()}>
                <MarkdownToolbar editTools={beta()} label="Note formatting" styleId="notebook-format-style"
                  format={(command, value) => mountedEditor?.format(command, value)}
                  help={() => { setHelpOpen(true); help.showModal(); }} />
              </Show>
              <Show when={!edit()}><NoteMetadataActions /></Show>
              <Show when={!locked()}>
                <button type="button" data-note-edit-control aria-pressed={beta()}
                  onPointerEnter={() => void NoteBetaEditor.preload()} onFocus={() => void NoteBetaEditor.preload()}
                  onClick={switchEditor}>Beta editor</button>
              </Show>
              <span class="notebook-mode-slot" ref={modeSlot} />
              <Show when={!edit()}>
                <IconButton
                  label="Markdown help"
                  icon="question-circle"
                  onClick={() => { setHelpOpen(true); help.showModal(); }}
                />
              </Show>

            </div>
            <Show when={panel() === "links"}>
              <section class="notebook-note-panel">
                <Show when={p.note?.source_url && p.note.source_url !== "/notebook" && !p.note.attachments?.some((n: Row) => n.source_key === key())}>
                  <a href={p.note?.source_url}>{p.note?.source_title}</a>
                </Show>
                <For each={p.note?.attachments || []}>
                  {(n) => (
                    <div>
                      <a href={n.source_url}>{n.source_title}</a>
                      <Show when={!locked()}>
                        <IconButton
                          label={"Unlink " + n.source_title}
                          icon="x-lg"
                          onClick={() =>
                            p.update(
                              "attachments",
                              p.note?.attachments.filter(
                                (item: Row) => item.source_key !== n.source_key,
                              ),
                            )
                          }
                        />
                      </Show>
                    </div>
                  )}
                </For>
                <Show when={!locked() && p.signed}>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(async () => {
                        const source = key(),
                          r = await json(
                            "/notebook/attachment?reference=" +
                              encodeURIComponent(reference().trim()),
                          );
                        if (source !== key()) return;
                        const links = [
                          ...(p.note?.attachments || []).filter(
                            (n: Row) => n.source_key !== r.source.source_key,
                          ),
                          r.source,
                        ];
                        p.update("attachments", links);
                        setReference("");
                      });
                    }}
                  >
                    <label>
                      Hadith or ayah reference
                      <input
                        class="form-control"
                        required
                        placeholder="bukhari:1 or quran:2:255"
                        value={reference()}
                        onInput={(e) => setReference(e.currentTarget.value)}
                      />
                    </label>
                    <button class="ux-secondary-action" disabled={working()}>
                      Link
                    </button>
                  </form>
                </Show>
              </section>
            </Show>
            <Show when={panel() === "fm"}>
              <label class="notebook-frontmatter">
                Frontmatter
                <textarea
                  class="form-control"
                  rows="6"
                  dir="ltr"
                  readOnly={locked()}
                  value={header()?.[1]?.replace(/\r?\n$/, "") || ""}
                  onInput={(e) => {
                    const raw = e.currentTarget.value;
                    p.update(
                      "markdown",
                      (raw ? "---\n" + raw + "\n---\n" : "") + body(),
                    );
                  }}
                />
              </label>
            </Show>
            <NumberedNoteBody>
              <Show when={edit()}>
                <Show when={!beta()} fallback={
                  <Show when={key()} keyed>{(_key) =>
                    <Suspense>
                      <NoteBetaEditor report={p.setStatus} search={searchNotes} body={body()} caret={clickedCaret} paper={paper}
                        change={changeBody} ready={(editor, root) => { mountedEditor = editor; setBetaRoot(root); clickedCaret = undefined; }} />
                    </Suspense>
                  }</Show>
                }>
                  <NoteBodyEditor
                    body={body()}
                    modeSlot={modeSlot}
                    paper={paper}
                    caret={clickedCaret}
                    ready={(editor) => {
                      clickedCaret = undefined;
                      mountedEditor = editor;
                    }}
                    search={searchNotes}
                    change={changeBody}
                  />
                </Show>
              </Show>
              <Show when={!edit()}>
                <div
                  ref={preview}
                  class="notebook-note-preview notebook-markdown"
                  tabindex="0"
                  aria-label="Note preview"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === preview && !locked())
                      setEdit(true);
                  }}
                  onClick={onPreviewClick}
                >
                  <FormattedBody rendered={rendered()} privateNote>
                    <LinkedText text={body()} />
                  </FormattedBody>
                </div>
              </Show>
            </NumberedNoteBody>
            <Show when={p.backlinks.length}>
              <h4>Backlinks</h4>
              <For each={p.backlinks}>
                {(n) => (
                  <button onClick={() => p.open(n)}>
                    {n.title || n.source_title}
                  </button>
                )}
              </For>
            </Show>
          </Show>
        </section>
        <Show when={p.expanded && headingRows().length}>
          <aside
            ref={followCurrentHeading}
            class="notebook-note-rail notebook-heading-rail ux-menu-list"
            classList={{ "notebook-rail-closed": !outline() }}
          >
            <button
              class="notebook-rail-heading"
              aria-label="On this note"
              aria-expanded={outline()}
              onClick={() => setOutline(!outline())}
            >
              <Icon name={outline() ? "chevron-right" : "chevron-left"} />
              <span>On this note</span>
            </button>
            <Show when={outline()}>
              <For each={headingRows()}>
                {(h) => (
                  <button
                    class="dropdown-item notebook-rail-item"
                    style={{
                      "padding-inline-start": (h.depth - 1) * 0.6 + 0.5 + "rem",
                    }}
                    aria-current={
                      activeHeading() === h.element ? "location" : undefined
                    }
                    onClick={() => navigation?.jump(h.element)}
                  >
                    <small>H{h.depth}</small> {h.text}
                  </button>
                )}
              </For>
              <NoteRailSize side="outline" />
            </Show>
          </aside>
        </Show>
      </div>
      <Show when={p.note?.conflict}>
        <div role="alert">
          This note changed elsewhere. Your edits are saved on this device.
          <button onClick={p.keepBoth}>Keep both versions</button>
        </div>
      </Show>
      <footer class="notebook-note-footer">
        <IconButton
          icon="sticky"
          label="My Notebook"
          onClick={() => {
            p.close();
            if (location.pathname !== "/notebook") location.assign("/notebook");
          }}
        />
        <Show when={p.note && tags()}>
          <div class="notebook-note-tags">
            <Show
              when={editTags() && !locked()}
              fallback={
                <button
                  aria-label="Edit note tags"
                  disabled={locked()}
                  onClick={() => setEditTags(true)}
                >
                  <Show when={noteTags().length} fallback="Add tags">
                    <For each={noteTags()}>
                      {(t) => <span class="ux-pill">{t}</span>}
                    </For>
                  </Show>
                </button>
              }
            >
              <input
                ref={(el) => queueMicrotask(() => el.focus())}
                aria-label="Tags separated by spaces"
                placeholder="Add tags separated by spaces"
                class="form-control"
                value={(p.note?.tags || []).join(" ")}
                onBlur={(e) => {
                  p.update(
                    "tags",
                    e.currentTarget.value
                      .trim()
                      .split(/[\s,]+/)
                      .filter(Boolean),
                  );
                  setEditTags(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </Show>
          </div>
        </Show>
        <span role="status">{p.status}</span>
        <label class="notebook-zoom">
          Text size{" "}
          <input
            type="range"
            min="75"
            max="200"
            step="5"
            value={zoom()}
            onInput={(e) => setZoom(+e.currentTarget.value)}
          />{" "}
          {zoom()}%
        </label>
        <Show when={p.note?.updated_at || p.note?.created_at}>
          <IconButton
            label="Note dates"
            icon="info-circle"
            onClick={() => toggle("dates")}
          />
        </Show>
        <IconButton
          label={tags() ? "Hide tags" : "Show tags"}
          icon="tags"
          aria-expanded={tags()}
          onClick={() => setTags(!tags())}
        />
        <IconButton
          data-note-edit-control
          label={edit() ? "Preview note" : "Edit Markdown"}
          icon={edit() ? "eye" : "pencil"}
          disabled={locked() || !p.note}
          onClick={() => edit() ? leaveEditor() : setEdit(true)}
        />
        <IconButton
          label="Download Markdown"
          icon="download"
          disabled={!p.note}
          onClick={() => void run(download)}
        />
        <Show when={p.note?.version || p.note?.dirty}>
          <IconButton
            label="Delete note"
            icon="trash"
            disabled={locked() || working()}
            onClick={() => void run(p.remove)}
          />
        </Show>
        <IconButton
          data-note-edit-control
          label="Save note"
          icon="check"
          disabled={locked() || !p.note}
          onClick={() =>
            void run(async () => {
              if (await p.save()) setEdit(false);
            })
          }
        />
      </footer>
      <Show when={panel() === "dates"}>
        <div class="notebook-note-panel">
          Created {p.note?.created_at} · Updated {p.note?.updated_at}
        </div>
      </Show>
      <dialog
        ref={help}
        class="ui-dialog notebook-help"
        onClose={() => setHelpOpen(false)}
        aria-label="Notebook formatting guide"
        onCancel={(e) => e.stopPropagation()}
      >
        <DialogHeading
          closeLabel="Close Markdown help"
          onClose={() => help.close()}
        >
          Notebook formatting guide
        </DialogHeading>
        <Show when={helpOpen()}><Suspense><NoteFormatHelp /></Suspense></Show>
      </dialog>
    </dialog>
  );
}

function NoteDrive() {
  let root!: HTMLDivElement;
  onMount(() => onCleanup(mountDrive(root)));
  return (
    <div ref={root}>
      <div
        class="notebook-drive-panel small"
        data-notebook-drive-panel
        data-notebook-drive-compact
        hidden
      >
        <span data-notebook-drive-message role="status" />
        <button data-notebook-drive-connect class="ux-secondary-action" hidden>
          Connect Google Drive
        </button>
      </div>
    </div>
  );
}

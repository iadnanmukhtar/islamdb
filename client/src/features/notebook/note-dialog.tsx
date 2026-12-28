import { useNavigate } from "@solidjs/router";
import { notebookBase } from "../../shared/notebook-path";
import { downloadFile } from "./markdown-files";
import type { DriveWizardController } from "./drive-wizard";
import { NoteHistoryPanel } from "./note-history-panel";
import { NotebookAccount, NotebookSettingsButton, NoteColors, NoteTextSize, type NotebookSettings } from "./notebook-settings";
import { NotebookBrand, NotebookInstallBanner, type NotebookInstall } from "./notebook-app";
import { FilterSearch } from "../../shared/filter-search";
import { normalizeSearch } from "../../../../shared/notebook-tags";
import { OverflowMenu } from "../../shared/overflow-menu";
import type { FloatingMode } from "./note-host";
import { HelpLink } from "../../shared/help-link";
import { samplerDefaults } from "./sampler-defaults";
import { splitNoteFrontmatter } from "./note-frontmatter";
import { normalizeNoteTitle } from "../../../../shared/notebook-links";
import { hydrateNoteMedia, uploadNoteFile, discardNoteUpload } from "./note-media";
import { FormattedBody } from "../../shared/formatted-body";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  Suspense,
  untrack,
} from "solid-js";
import { previewCaret, type NoteCaret } from "./preview-caret";
import { LiveMarkdownEditor, type MarkdownControls } from "../markdown-editor/editor";
import { notebookTagCounts } from "./note-tag-rename";
import { NoteTagRenameDialog } from "./note-tag-rename-dialog";
import { NoteTagInput } from "./note-tag-input";
import { LinkedNotes } from "./note-links";
import { NoteRail, railLabels, type Rail } from "./note-rail";
import { NumberedNoteBody } from "./note-lines";
import { matchesNote, notebookOrder, type NotebookSearch } from "./note-search";
import { EditorView } from "@codemirror/view";
import { noteOutline } from "./note-outline";
import { DialogHeading } from "../../shared/dialog-heading";
import { IconButton } from "../../shared/icon-button";
import { Icon } from "../../shared/icon";
import { auth, db, type Row } from "../../shared/data";
import { notebookJson as json } from "./notebook-request";
import { LinkedText, noteBodyTags, sourceOutline } from "./note-renderer";
import { MarkdownToolbar } from "../../shared/markdown-toolbar";


// Leave horizontal gestures, browser zoom and scrolling at either end to the browser.
function scrollFormatting(event: WheelEvent & { currentTarget: HTMLDivElement }) {
  if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return;
  const bar = event.currentTarget;
  const before = bar.scrollLeft;
  const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
    event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? bar.clientWidth : 1;
  bar.scrollLeft += event.deltaY * unit;
  if (bar.scrollLeft !== before) event.preventDefault();
}

type Props = {
  searchNotes: NotebookSearch["load"];
  replaceNotes: NotebookSearch["save"];
  note?: Row;
  notes: Row[];
  backlinks: Row[];
  renameTag: (old: string, name: string) => Promise<string>;
  signed: boolean;
  settings: NotebookSettings;
  floating?: FloatingMode;
  float: (mode: FloatingMode) => void;
  app: boolean;
  openFiles: () => void;
  install: NotebookInstall;
  hasLanding: boolean;
  wizard: DriveWizardController;
  expanded: boolean;
  more: boolean;
  status: string;
  syncState?: "offline" | "sending" | "connect" | "retry" | "pending";
  retryAt?: number;
  syncNow: () => Promise<void>;
  setStatus: (status: string) => void;
  update: (field: string, value: unknown) => void;
  open: (note?: Row) => void;
  expand: (value: boolean) => void;
  close: () => void;
  tidyFootnotes: () => void;
  save: () => Promise<boolean | undefined>;
  resetSampler: () => Promise<void>;
  owner: string;
  recover: (version: Row) => Promise<void>;
  resolveVersion: (keepBoth: boolean) => Promise<void>;
  remove: () => Promise<void>;
  loadMore: () => void;
};

export function NoteDialog(p: Props) {
  let dialog!: HTMLDialogElement,
    paper!: HTMLElement,
    preview!: HTMLDivElement;
  let mountedEditor: MarkdownControls | undefined;
  const [liveView, setLiveView] = createSignal<EditorView>();
  let pendingMatch: {anchor: number; head: number} | undefined;
  const notebookSearch: NotebookSearch = {
    get current() { return key(); },
    load: p.searchNotes,
    save: p.replaceNotes,
    async jump(note, anchor, head) {
      const latest = await db.notes.get([note.owner, note.source_key]);
      if (!dialog.open || !latest || latest.markdown !== note.markdown ||
          (note.owner !== "device" && note.owner !== auth()?.uid))
        throw Error("The note changed. Reopen the search to see current matches.");
      pendingMatch = {anchor, head};
      p.open(latest);
    },
  };
  let clickedCaret: NoteCaret | undefined;
  const [edit, setEdit] = createSignal(false),
    [locked, lock] = createSignal(false),
    [panel, setPanel] = createSignal(""),
    [tags, setTags] = createSignal(true),
    [editTags, setEditTags] = createSignal(false),
    [share, setShare] = createSignal(""),
    [working, setWorking] = createSignal(false),
    [reference, setReference] = createSignal(""),
    [rendered, setRendered] = createSignal("");
  const markdown = createMemo(() => String(p.note?.markdown || ""));
  const frontmatter = createMemo(() => splitNoteFrontmatter(markdown()));
  const body = () => frontmatter().body;
  const [renameFrom,setRenameFrom] = createSignal("");
  const noteTags = createMemo(() => noteBodyTags(body(), p.note?.tags || []));
  let tagSpace!: HTMLDivElement;
  const [tagLimit, setTagLimit] = createSignal(2);
  onMount(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setTagLimit(width < 110 ? 0 : width < 180 ? 1 : width < 390 ? 2 : 4);
    });
    observer.observe(tagSpace);
    onCleanup(() => observer.disconnect());
  });
  const changeBody = (text: string) =>
    p.update("markdown", frontmatter().header + text);
  const key = createMemo(() => p.note?.source_key);
  const [headingRows, setHeadings] = createSignal<{text:string; depth:number}[]>([]);
  const [activeHeading, setActiveHeading] = createSignal(-1);
  let jumpToHeading: (index: number) => void = () => {};
  createEffect(() => {
    key();
    if (edit()) {
      const view = liveView();
      if (!view || !showRails()) { setHeadings([]); return; }
      const rows = sourceOutline(body());
      setHeadings(rows);
      const readingTop = () => paper.getBoundingClientRect().top +
        (paper.querySelector<HTMLElement>(".notebook-note-meta")?.offsetHeight || 40);
      const position = () => {
        const height = readingTop() + 4 - view.documentTop;
        const line = view.state.doc.lineAt(view.lineBlockAtHeight(height).from).number;
        let index = 0;
        while (index + 1 < rows.length && rows[index + 1].line <= line) index++;
        setActiveHeading(index);
      };
      jumpToHeading = index => {
        const row = rows[index];
        if (!row || row.line > view.state.doc.lines) return;
        const pos = view.state.doc.line(row.line).from;
        // Let CodeMirror resolve estimated offscreen heights before scrolling.
        view.dispatch({effects: EditorView.scrollIntoView(pos, {
          y: "start", yMargin: readingTop() - paper.getBoundingClientRect().top,
        })});
      };
      const frame = requestAnimationFrame(position);
      paper.addEventListener("scroll", position, {passive:true});
      onCleanup(() => { cancelAnimationFrame(frame); paper.removeEventListener("scroll",position); });
      return;
    }
    let disposed = false;
    let navigation: ReturnType<typeof noteOutline> | undefined;
    queueMicrotask(() => {
      if (disposed || !preview || !paper) return;
      let elements: HTMLElement[] = [];
      navigation = noteOutline(preview, paper, rows => {
        elements = rows.map(h => h.element);
        setHeadings(rows);
      }, el => setActiveHeading(el ? elements.indexOf(el) : -1));
      jumpToHeading = index => { if (elements[index]) navigation?.jump(elements[index]); };
    });
    onCleanup(() => { disposed = true; navigation?.dispose(); });
  });

  createEffect(() => {
    key();
    untrack(() => {
      setEdit(!!p.note);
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
  const mini = () => !p.expanded && p.floating === "mini";
  const [mobile, setMobile] = createSignal(false);
  const drawers = () => mobile() && !mini();
  const showRails = () => p.expanded || drawers();
  const drawer = (side: Rail) => dialog.querySelector<HTMLDialogElement>(`.notebook-drawer[data-side="${side}"]`);
  const [query, setQuery] = createSignal("");
  const recent = createMemo(() => {
    const term = normalizeSearch(query().trim());
    return p.notes.filter(note => matchesNote(note, term)).sort(notebookOrder);
  });
  const navigate = useNavigate();
  function allNotes() {
    const target = notebookBase(location.pathname);
    const leaveReader = !p.app && !p.hasLanding;
    drawer("recent")?.close();
    p.close();
    if (leaveReader) navigate(target);
  }
  function selectRecent(note?: Row) {
    setQuery("");
    drawer("recent")?.close();
    if (!note || note.source_key !== key()) p.open(note);
  }
  const DrawerButton = (props: {side: Rail}) => (
    <IconButton class="notebook-drawer-trigger" label={railLabels[props.side]}
      icon={props.side === "recent" ? "clock-history" : "list-nested"}
      aria-haspopup="dialog" onClick={() => drawer(props.side)?.showModal()} />
  );
  onMount(() => {
    const query = matchMedia("(max-width: 767.98px)");
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener("change", update);
    onCleanup(() => query.removeEventListener("change", update));
  });
  createEffect(() => {
    const minimized = p.floating === "minimized";
    const modal = !mini();
    if (dialog.open && (minimized || dialog.matches(":modal") !== modal)) dialog.close();
    if (minimized) {
      setPanel("");
      return;
    }
    if (!dialog.open) {
      if (!modal) {
        dialog.show();
        // Native dialog focus defaults to the title, opening phone keyboards on restore.
        dialog.querySelector<HTMLElement>('[aria-label="Minimize note"]')?.focus({preventScroll:true});
      } else dialog.showModal();
    }
  });
  createEffect(() => {
    const viewport = window.visualViewport;
    if (!mini() || !viewport) return;
    const resize = () => {
      dialog.style.setProperty("--note-visible", viewport.height + "px");
      dialog.style.setProperty("--note-keyboard", Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + "px");
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    onCleanup(() => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    });
  });
  onMount(() => {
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
  async function createPost() {
    const destination = "/community/write?source=" + encodeURIComponent(key());
    if (!p.app) {
      if (await p.save()) location.assign(destination);
      return;
    }
    // Open during the click so a slow save cannot trigger the popup blocker.
    const writer = window.open("about:blank", "_blank");
    if (!writer) throw Error("Allow pop-ups to open the Community editor.");
    writer.opener = null;
    try {
      if (await p.save()) writer.location.replace(destination);
      else writer.close();
    } catch (error) {
      writer.close();
      throw error;
    }
  }
  async function download() {
    const text = p.signed
      ? (await json("/notebook/download", "POST", p.note)).markdown
      : markdown();
    downloadFile((p.note?.title || "Note") + ".md",
      new Blob([text], {type:"text/markdown;charset=utf-8"}));
  }
  function openWiki(title: string) {
    void run(async () => {
      const source = key();
      if (p.signed && navigator.onLine) {
        const result = await json("/notebook/links?title=" + encodeURIComponent(title));
        if (source === key() && result.note && result.note.source_key !== source) p.open(result.note);
      } else {
        if (p.note && normalizeNoteTitle(p.note.title || "") === normalizeNoteTitle(title)) return;
        const matches = p.notes.filter(note => normalizeNoteTitle(note.title || "") === normalizeNoteTitle(title));
        if (matches.length !== 1) throw Error(matches.length ? "Multiple notes have this title." : "This linked note could not be found on this device.");
        p.open(matches[0]);
      }
    });
  }
  function onPreviewClick(e: MouseEvent) {
    const target = e.target as Element;
    const wiki = target.closest<HTMLElement>("[data-notebook-wiki]");
    if (wiki?.dataset.notebookWiki) {
      e.preventDefault();
      openWiki(wiki.dataset.notebookWiki);
      return;
    }
    const fragment = target.closest("a")?.getAttribute("href");
    if (fragment === location.pathname && /^\/(?:quran\/)?notebook$/.test(fragment) &&
        !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      p.close();
      return;
    }
    if (fragment?.startsWith("#") && fragment.length > 1) {
      const anchor = preview.querySelector<HTMLElement>("#" + CSS.escape(fragment.slice(1)));
      if (anchor) {
        e.preventDefault();
        anchor.scrollIntoView({block:"center"});
        return;
      }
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
  const MiniButton = () => (
    <IconButton label="Open mini editor" icon="square" disabled={!p.note}
      onClick={() => p.float("mini")} />
  );
  const Metadata = () => (
    <>
      <Show when={samplerDefaults(key())}>
        <IconButton
          label="Reset sampler to default"
          class="notebook-sampler-reset"
          icon="arrow-counterclockwise"
          disabled={locked() || working()}
          onClick={() => void run(p.resetSampler)}
        >Reset sampler</IconButton>
      </Show>
      <Show when={edit()}><NoteMetadataActions /></Show>
    </>
  );
  const SettingsAction = () => <Show when={p.app}>
    <hr />
    <NotebookSettingsButton settings={p.settings} />
  </Show>;
  const NoteActions = () => (
    <>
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
    </>
  );
  return (
    <dialog
      ref={dialog}
      class="ui-dialog notebook-note-dialog ux-system"
      classList={{ "notebook-workspace": p.app, "notebook-expanded": p.expanded, "notebook-mini": mini() }}
      data-note-theme={p.settings.active().theme}
      data-hide-numbers={p.settings.active().lineNumbers ? undefined : ""}
      aria-label="Personal note"
      onFocusOut={(e) => {
        const surface = ".notebook-edit-body,.community-writer-format,.notebook-find-dialog";
        if (edit() && e.target instanceof Element && e.target.closest(surface) &&
          !(e.relatedTarget instanceof Element && e.relatedTarget.closest(surface))) p.tidyFootnotes();
      }}
      onCancel={(e) => {
        e.preventDefault();
        p.expanded && !p.app ? p.expand(false) : p.close();
      }}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
          e.preventDefault();
          if (!locked()) void p.save();
        }
      }}
    >
      <Show when={p.app}><NotebookInstallBanner install={p.install} /></Show>
      <DialogHeading
        onClose={p.close}
        hideClose={p.app}
        customHeading={
          <>
            <Show when={p.app && !mobile()}><NotebookBrand /></Show>
            <Show when={drawers()}><DrawerButton side="recent" /></Show>
            <h2 class="notebook-note-title">
              <Show when={p.note?.driveFileUrl} fallback={<Icon name="sticky" />}>
                {url => <a class="notebook-title-drive-link" href={url()} target="_blank" rel="noopener"
                  aria-label="Open note in Google Drive" title="Open note in Google Drive">
                  <img src="/static/img/notebook-drive.svg" width="20" height="18" alt="" />
                </a>}
              </Show>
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
            <Show when={drawers() && headingRows().length > 0}><DrawerButton side="outline" /></Show>
            <div class="notebook-note-tools">
              <Show when={mini() || mobile()} fallback={<><Metadata /><NoteActions /></>}>
                <OverflowMenu label="More note actions">
                  <Show when={!p.app && !mini() && !p.floating}><MiniButton /></Show>
                  <Metadata />
                  <NoteActions />
                  <SettingsAction />
                </OverflowMenu>
              </Show>
            </div>
            <Show when={p.app} fallback={<div class="notebook-window-controls">
              <IconButton label="Minimize note" icon="dash" disabled={!p.note}
                onClick={() => p.float("minimized")} />
              <Show when={!mobile() && !mini() && !p.floating}><MiniButton /></Show>
              <IconButton
                data-note-edit-control
                label={p.expanded ? "Exit full screen" : "Expand note"}
                icon={p.expanded ? "fullscreen-exit" : "arrows-fullscreen"}
                aria-pressed={p.expanded}
                disabled={!p.note}
                onClick={() => p.expand(!p.expanded)}
              />
            </div>}><NotebookAccount /></Show>
          </>
        }
      />
      <Show when={panel() === "theme"}>
        <div
          class="notebook-note-panel settings-themes"
          aria-label="Note background"
        >
          <NoteColors selected={p.settings.active().theme} select={theme => void run(async () => {
            await p.settings.saveTheme(theme);
            setPanel("");
          })} />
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
          <button disabled={working()} onClick={() => void run(createPost)}>
            Create a Community post
          </button>
        </section>
      </Show>
      <div class="notebook-note-workspace">
        <Show when={showRails()}>
          <NoteRail side="recent" mobile={mobile()}>
            <FilterSearch icon="search" label="Search notes" value={query()} onChange={setQuery} />
            <div class="notebook-rail-actions">
              <button class="ux-primary-action" data-note-edit-control onClick={() => selectRecent()}>
                <Icon name="plus" /> New note
              </button>
              <button class="ux-secondary-action" onClick={allNotes}><Icon name="list" /> All notes</button>
            </div>
            <Show when={query() && !recent().length}><p class="small" role="status">No matching notes.</p></Show>
            <For each={recent()}>
              {(n) => (
                <button
                  class="dropdown-item notebook-rail-item"
                  aria-current={n.source_key === key() ? "page" : undefined}
                  onClick={() => selectRecent(n)}
                >
                  <Icon name="sticky" /> {n.title || n.source_title}
                </button>
              )}
            </For>
            <Show when={p.more}>
              <button onClick={p.loadMore}>More notes</button>
            </Show>
          </NoteRail>
        </Show>
        <section
          ref={paper}
          class="notebook-note-paper"
          style={{ "--notebook-scale": String(p.settings.size() / 100) }}
        >
          <Show when={p.signed}>
            <Show when={p.hasLanding} fallback={<NoteDrive wizard={p.wizard} />}>
              <Show when={p.wizard.setup() && !p.wizard.visible()}>
                <div class="notebook-drive-panel small">
                  <button type="button" class="ux-secondary-action" onClick={p.wizard.open}>
                    {p.wizard.setup()!.label}
                  </button>
                </div>
              </Show>
            </Show>
          </Show>
          <Show
            when={p.note}
            fallback={<p role="status">{p.status || "Loading note…"}</p>}
          >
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
                <MarkdownToolbar editTools label="Note formatting" styleId="notebook-format-style"
                  onWheel={scrollFormatting}
                  format={(command, value) => mountedEditor?.format(command, value)} />
              </Show>
              <Show when={!edit()}><NoteMetadataActions /></Show>
              <Show when={!edit()}>
                <HelpLink guide="markdown" label="Markdown help" />
              </Show>

            </div>
            <Show when={panel() === "links"}>
              <section class="notebook-note-panel notebook-links-panel">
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
                  rows="3"
                  dir="ltr"
                  readOnly={locked()}
                  value={frontmatter().fields}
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
                <Show when={key()} keyed>{(_key) =>
                  <Suspense>
                    <LiveMarkdownEditor notebook={notebookSearch} numbered autofocus={!dialog?.querySelector(".notebook-title-input:focus")} upload={uploadNoteFile} discardUpload={discardNoteUpload} openWiki={openWiki} report={p.setStatus} search={searchNotes} body={body()} caret={clickedCaret} paper={paper}
                      change={changeBody} ready={(editor, _root, view) => {
                        mountedEditor = editor;
                        setLiveView(view);
                        clickedCaret = undefined;
                        if (view && pendingMatch) {
                          view.dispatch({selection: pendingMatch, effects: EditorView.scrollIntoView(pendingMatch.anchor, {y:"center"})});
                          pendingMatch = undefined;
                          view.focus();
                        }
                      }} />
                  </Suspense>
                }</Show>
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
              <nav class="notebook-backlinks" aria-label="Backlinks">
                <h4><Icon name="link-45deg" /> Backlinks <span>{p.backlinks.length}</span></h4>
                <ul><For each={p.backlinks}>{note =>
                  <li><button type="button" onClick={() => p.open(note)}>
                    <Icon name="sticky" /><bdi>{note.title || note.source_title}</bdi>
                  </button></li>
                }</For></ul>
              </nav>
            </Show>
          </Show>
        </section>
        <Show when={showRails() && headingRows().length > 0}>
          <NoteRail side="outline" mobile={mobile()}>
            <For each={headingRows()}>
              {(h, index) => (
                <button
                  class="dropdown-item notebook-rail-item"
                  style={{
                    "padding-inline-start": (h.depth - 1) * 0.6 + 0.5 + "rem",
                  }}
                  aria-current={
                    activeHeading() === index() ? "location" : undefined
                  }
                  onClick={() => {
                    drawer("outline")?.close();
                    jumpToHeading(index());
                  }}
                >
                  <small>H{h.depth}</small> {h.text}
                </button>
              )}
            </For>
          </NoteRail>
        </Show>
      </div>
      <Show when={p.note?.conflict}>
        <div class="notebook-conflict" role="alert">
          <span>Another version exists. Keep this version to replace it, or save both as separate notes.</span>
          <div>
            <button class="ux-primary-action" disabled={working()} onClick={() => void run(() => p.resolveVersion(false))}>Keep this version</button>
            <button class="ux-secondary-action" disabled={working()} onClick={() => void run(() => p.resolveVersion(true))}>Keep both versions</button>
          </div>
        </div>
      </Show>
      <Show when={p.syncState} fallback={<span class="notebook-save-status" role="status">{p.note && p.status}</span>}>
        {state => <SyncStatus state={state()} deadline={p.retryAt} sync={p.syncNow} />}
      </Show>
      <footer class="notebook-note-footer">
        <IconButton
          label={tags() ? "Hide tags" : "Show tags"}
          icon="tags"
          aria-expanded={tags()}
          onClick={() => setTags(!tags())}
        />
        <div ref={tagSpace} class="notebook-tag-space">
          <Show when={p.note && tags()}>
            <div class="notebook-note-tags">
              <Show
                when={editTags() && !locked()}
                fallback={
                  <button
                    aria-label="Edit note tags" title={noteTags().join(", ")}
                    disabled={locked()}
                    onClick={() => setEditTags(true)}
                  >
                    <Show when={noteTags().length} fallback="Add tags">
                      <For each={noteTags().slice(0, tagLimit())}>
                        {(t) => <span class="ux-pill" dir="auto">{t}</span>}
                      </For>
                      <Show when={noteTags().length > tagLimit()}>
                        <span class="ux-pill notebook-tag-count">+{noteTags().length - tagLimit()}</span>
                      </Show>
                    </Show>
                  </button>
                }
              >
                <NoteTagInput initial={p.note?.tags || []} inline={noteBodyTags(body(), [])}
                  notes={p.notes} signed={p.signed}
                  commit={values => { p.update("tags", values); setEditTags(false); }} />
              </Show>
            </div>
          </Show>
        </div>
        <Show when={mini() && !locked()}>
          <IconButton class="notebook-preview-toggle" label={edit() ? "Preview" : "Edit"}
            icon={edit() ? "eye" : "pencil"} onClick={() => edit() ? leaveEditor() : setEdit(true)}>
            <span>{edit() ? "Preview" : "Edit"}</span>
          </IconButton>
        </Show>
        <OverflowMenu label="Text size" trigger={<>Aa <Icon name="chevron-down" /></>}>
          <NoteTextSize value={p.settings.size()} change={p.settings.setZoom} />
        </OverflowMenu>
        <OverflowMenu label="More notebook actions">
          <IconButton
            icon="sticky"
            label="My Notebook"
            onClick={allNotes}
          />
          <Show when={noteTags().length && !locked()}><IconButton label="Rename tag" icon="pencil" onClick={() => setRenameFrom(noteTags()[0])} /></Show>
          <Show when={p.note?.updated_at || p.note?.created_at}>
            <IconButton
              label="Note dates"
              icon="info-circle"
              onClick={() => toggle("dates")}
            />
          </Show>
          <IconButton
            label="Version history" icon="clock-history" onClick={() => toggle("history")} />
          <Show when={p.app}>
            <IconButton label="Open .md files" icon="markdown" onClick={p.openFiles} />
          </Show>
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
          <Show when={!mobile() && !mini()}><SettingsAction /></Show>
        </OverflowMenu>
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
      <Show when={renameFrom()}>{initial => <NoteTagRenameDialog initial={initial()}
        tags={notebookTagCounts([...p.notes.filter(n => n.source_key !== p.note?.source_key), ...(p.note ? [p.note] : [])])}
        close={() => setRenameFrom("")} rename={async (old,name) => p.setStatus(await p.renameTag(old,name))} />}</Show>
      <Show when={panel() === "history" && p.note}>
        <NoteHistoryPanel note={p.note!} owner={p.owner} close={() => setPanel("")}
          recover={version => void run(() => p.recover(version))} />
      </Show>
      <Show when={panel() === "dates"}>
        <div class="notebook-note-panel">
          Created {p.note?.created_at} · Updated {p.note?.updated_at}
        </div>
      </Show>
    </dialog>
  );
}

function NoteDrive(p: {wizard: DriveWizardController}) {
  let root!: HTMLDivElement;
  onMount(() => onCleanup(p.wizard.mount(root)));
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

function SyncStatus(p: {state: string; deadline?: number; sync: () => Promise<void>}) {
  const [seconds, setSeconds] = createSignal(0);
  createEffect(() => {
    const deadline = p.deadline;
    if (p.state !== "retry" || !deadline) return setSeconds(0);
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    onCleanup(() => clearInterval(timer));
  });
  const message = () => {
    switch (p.state) {
      case "offline": return "Sync will resume when you’re online.";
      case "connect": return "Connect Google Drive to sync.";
      case "sending": return "Syncing…";
      case "retry": return seconds() ? "Retrying sync in " + seconds() + "s." : "Retrying sync…";
      default: return "Sync pending.";
    }
  };
  return <div class="notebook-save-status notebook-sync-status">
    <span role="status"><span>Saved on this device.</span>{" "}<span aria-live="off">{message()}</span></span>
    <Show when={p.state === "retry" || p.state === "pending"}>
      <button type="button" onClick={() => void p.sync()}>Sync now</button>
    </Show>
  </div>;
}

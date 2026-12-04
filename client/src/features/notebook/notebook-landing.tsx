import { OverflowMenu } from "../../shared/overflow-menu";
import { PageMetadata } from "../../shared/page-metadata";
import {
  createEffect,
  createMemo,
  lazy,
  Suspense,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  untrack,
} from "solid-js";
import { Portal } from "solid-js/web";
import type { Row } from "../../shared/data";
import { notebookJson as json, notebookResponse } from "./notebook-request";

import { DialogHeading } from "../../shared/dialog-heading";
import { FilterSearch } from "../../shared/filter-search";
import { IconButton } from "../../shared/icon-button";
import { Icon } from "../../shared/icon";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";
import { mountDrive } from "../settings/settings-drive-controls";
import { cardTags, notebookTagCounts } from "./note-tag-rename";
import { NoteTagRenameDialog } from "./note-tag-rename-dialog";
import { syncNotebookCards } from "./notebook-cache";
const NoteFormatHelp = lazy(() => import("./note-format-help"));

const general: Row = {
  source_url: "/notebook",
  source_key: "general",
  source_title: "General note",
  markdown: "",
  version: 0,
};
const normalize = (s: string) =>
  s.normalize("NFKD").replace(/[\p{M}ـʿʾ]/gu, "").toLowerCase();

function excerpt(markdown: string, html?: string) {
  let text = markdown;
  if (typeof html === "string") {
    const body = new DOMParser().parseFromString(html, "text/html").body;
    body.querySelectorAll("button").forEach((button) => button.remove());
    body
      .querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,tr,br")
      .forEach((el) => el.append(" "));
    text = body.textContent;
  }
  text = (text || "").replace(/\s+/g, " ").trim();
  if (text.length > 220) return text.slice(0, 220).trimEnd() + "…";
  return text;
}

export function NotebookLanding(p: {
  owner: string;
  theme: string;
  localNotes: Row[];
  filters: { query: string; tag: string };
  open: (note?: Row) => void;
  renameTag: (old: string, name: string) => Promise<string>;
}) {
  const [renameFrom, setRenameFrom] = createSignal("");
  const [helpOpen, setHelpOpen] = createSignal(false);
  const [query, setQuery] = createSignal(p.filters.query),
    [tag, setTag] = createSignal(p.filters.tag);
  onCleanup(() => {
    p.filters.query = query();
    p.filters.tag = tag();
  });
  const [limit, setLimit] = createSignal(12);
  const [stats, setStats] = createSignal<Row>(),
    [ready, setReady] = createSignal(false);
  const [status, setStatus] = createSignal(""),
    [failed, setFailed] = createSignal(false);
  const [downloading, setDownloading] = createSignal(false),
    [prompt, setPrompt] = createSignal(false);
  const [mobileOpen, setMobileOpen] = createSignal(false),
    [trigger, setTrigger] = createSignal<HTMLElement>();
  const [revision, reload] = createSignal(0);
  const [online, setOnline] = createSignal(true);
  const signed = () => !!p.owner && p.owner !== "device";
  let dialog!: HTMLDialogElement,
    drive!: HTMLDivElement,
    sentinel!: HTMLDivElement;
  const owned = createMemo(() => p.localNotes.filter(note => note.owner === p.owner));
  const tags = createMemo(() => {
    const counts = notebookTagCounts(owned());
    const peak = Math.log2(Math.max(2, ...counts.map(t => t.count)));
    return counts.map(t => ({
      ...t, prominence: Math.log2(t.count) / peak,
    }));
  });
  const filtered = createMemo(() => {
    const search = normalize(query().trim()), label = normalize(tag().trim().replace(/^#/, ""));
    return owned().filter(note =>
      (!search || normalize([note.source_title, note.title, note.markdown].join(" ")).includes(search)) &&
      (!label || cardTags(note).some((t: string) => normalize(t) === label))
    ).sort((a, b) => Number(!!b.dirty) - Number(!!a.dirty) ||
      String(b.updated_at || "").localeCompare(String(a.updated_at || "")) ||
      a.source_key.localeCompare(b.source_key));
  });
  const visible = createMemo(() => {
    const notes = filtered();
    return notes.length || query().trim() || tag().trim() || status() ? notes.slice(0, limit()) : [general];
  });
  function checkMore() {
    if (sentinel?.isConnected && limit() < filtered().length &&
        sentinel.getBoundingClientRect().top < innerHeight + 300) setLimit(n => n + 12);
  }
  createEffect(() => { query(); tag(); setLimit(12); });
  createEffect(() => { visible(); requestAnimationFrame(checkMore); });
  createEffect(() => {
    const owner = p.owner;
    revision();
    let active = true;
    onCleanup(() => { active = false; });
    setStats(undefined);
    setReady(false);
    setFailed(false);
    setStatus("");
    if (!signed() || !online()) return;
    if (!untrack(owned).length) setStatus("Loading…");
    void json("/notebook/stats").then(r => {
      if (active && Number.isSafeInteger(r.lifetime_created)) setStats(r);
    }).catch(() => {});
    void syncNotebookCards(owner).then(skipped => {
      if (!active) return;
      setStatus(skipped ? skipped + (skipped === 1 ? " note" : " notes") + " could not be loaded." : "");
      setReady(true);
    }).catch(error => {
      if (active) { setFailed(true); setStatus(error.message); }
    });
  });
  const lifetime = createMemo(() => Math.max(stats()?.lifetime_created || 0,
    ...owned().map(n => Number(n.lifetime_created) || 0)));
  createEffect(() => {
    if (signed()) onCleanup(untrack(() => mountDrive(drive)));
  });
  onMount(() => {
    setTrigger(document.getElementById("notebook-filter-trigger") || undefined);
    const refresh = () => {
      setOnline(navigator.onLine);
      reload((n) => n + 1);
    };
    setOnline(navigator.onLine);
    window.addEventListener("offline", refresh);
    const media = matchMedia("(min-width: 992px)");
    const resize = () => {
      if (media.matches) setMobileOpen(false);
      checkMore();
    };
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", checkMore, { passive: true });
    window.addEventListener("online", refresh);
    document.addEventListener("notebookDriveConnected", refresh);
    onCleanup(() => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", checkMore);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      document.removeEventListener("notebookDriveConnected", refresh);
    });
  });
  async function download() {
    setDownloading(true);
    try {
      const response = await notebookResponse("/notebook/download");
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "My Notebook.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setDownloading(false);
    }
  }
  const filter = () => (
    <aside class="notebook-tag-rail" aria-label="Notebook tags">
      <header class="notebook-tag-heading">
        <h2 class="ux-rail-title">Tags</h2>
        <OverflowMenu label="Tag actions">
          <button type="button" disabled={!tags().length} onClick={() => {
            setRenameFrom(tags().find(t => normalize(t.tag) === normalize(tag()))?.tag || tags()[0].tag);
          }}><Icon name="pencil" /> Rename tag</button>
        </OverflowMenu>
      </header>
      <FilterSearch
        label="Filter by tag"
        clearLabel="Clear tag filter"
        value={tag()}
        onChange={setTag}
        disabled={!signed()}
      />
      <ul class="notebook-tag-list">
        <For
          each={tags().filter((t) =>
            normalize(t.tag).includes(
              normalize(tag().trim().replace(/^#/, "")),
            ),
          )}
        >
          {(t) => (
            <li><button
              type="button"
              class="notebook-tag-option"
              style={{"font-size": (0.875 + 0.45 * t.prominence) + "rem",
                "font-weight": Math.round(400 + 350 * t.prominence)}}
              title={t.count + (t.count === 1 ? " note" : " notes")}
              aria-current={tag() === t.tag ? "true" : undefined}
              aria-pressed={tag() === t.tag}
              onClick={() => setTag(t.tag)}
            >
              <span class="notebook-tag-label" dir="auto">{t.tag}</span>
              <span class="visually-hidden">, {t.count} {t.count === 1 ? "note" : "notes"}</span>
            </button></li>
          )}
        </For>
      </ul>
    </aside>
  );
  return (
    <main
      class="container notebook-landing ux-system"
      data-note-theme={p.theme}
    >
      <PageMetadata title="My notebook" description="Your private reading notes" robots="noindex,nofollow" />
      <section aria-label="Private notes">
        <header class="notebook-heading ux-page-heading d-flex align-items-center justify-content-between mb-3">
          <div>
            <h1 class="ux-page-title mb-0">My notebook</h1>
            <Show when={stats()}>
              {(s) => (
                <p
                  class="small text-muted mb-0"
                  aria-live="polite"
                  title={
                    "Lifetime total, including deleted notes." +
                    (s().backfill_incomplete
                      ? " Some older file records are unavailable and may not be included."
                      : "")
                  }
                >
                  {lifetime().toLocaleString()}{" "}
                  {lifetime() === 1 ? "note" : "notes"} created
                </p>
              )}
            </Show>
          </div>
          <div class="notebook-tools">
            <button type="button" class="ux-primary-action" onClick={() => signed() ? p.open() : setPrompt(true)}>
              <Icon name="plus" /> New note
            </button>
            <IconButton class="ux-secondary-action" label="Notebook help" icon="question-circle"
              onClick={() => { setHelpOpen(true); dialog.showModal(); }} />
            <IconButton class="ux-secondary-action" label="Download notebook as ZIP" icon="download"
              disabled={!ready() || downloading()} onClick={download} />
          </div>
        </header>
        <div ref={drive}>
          <div
            class="notebook-drive-panel small mb-3"
            data-notebook-drive-panel
            hidden
          >
            <svg
              viewBox="0 0 48 42"
              width="20"
              role="img"
              aria-label="Google Drive"
            >
              <path fill="#0F9D58" d="M16 0 0 28l8 14L24 14Z" />
              <path fill="#F4B400" d="M16 0h16l16 28H32Z" />
              <path fill="#4285F4" d="M16 28h32l-8 14H8Z" />
            </svg>
            <span data-notebook-drive-message role="status" />
            <button
              class="ux-secondary-action ms-auto"
              data-notebook-drive-connect
              hidden
            >
              Connect Google Drive
            </button>
          </div>
        </div>
        <Show when={!signed()}>
          <p id="notebook-signin" class="text-muted mb-3">
            Sign in to save your notes.
          </p>
        </Show>
        <p class="small text-muted mb-3">
          Write a note here, or use the <Icon name="sticky" /> note icon beside a hadith, an ayah, or a passage of tafsir as you read.
        </p>
        <FilterSearch
          class="mb-3"
          label="Search notes"
          placeholder="Search all notes by source or text"
          clearLabel="Clear note search"
          value={query()}
          onChange={setQuery}
          disabled={!signed()}
        />
        <p class="notebook-list-status" role="status">
          {status() || (!visible().length ? "No matching notes." : "")}
        </p>
        <div class="notebook-tiles">
          <For each={visible().map(note => note.source_key)}>
            {(key, index) => {
              const note = () => visible()[index()];
              const markdown = createMemo(() => note().markdown);
              const html = createMemo(() => note().html);
              const labels = createMemo(() => cardTags(note()));
              const preview = createMemo(() => excerpt(markdown(), html()) ||
                (key === "general" ? "Create a new private note." : ""));
              return (
                <article class="notebook-tile">
                  <button
                    class="notebook-tile-open"
                    disabled={!signed() && note() === general}
                    aria-describedby={!signed() && note() === general ? "notebook-signin" : undefined}
                    aria-label={"Open note: " + (note().title || note().source_title)}
                    onClick={() => p.open(note() === general ? { ...general } : note())}
                  >
                    <span class="notebook-tile-title">
                      <Icon name="sticky" />
                      <span dir="auto">{note().title || note().source_title}</span>
                    </span>
                    <span class="notebook-tile-preview" dir="auto">
                      <For
                        each={preview().split(
                          /([\p{Script_Extensions=Arabic}\u200c\u200d]+(?:[ \t]+[\p{Script_Extensions=Arabic}\u200c\u200d]+)*)/gu,
                        )}
                      >
                        {(part) => (
                          <span
                            classList={{
                              "notebook-arabic":
                                /\p{Script_Extensions=Arabic}/u.test(part),
                            }}
                          >
                            {part}
                          </span>
                        )}
                      </For>
                    </span>
                  </button>
                  <Show when={labels().length}>
                    <div class="notebook-tile-tags">
                      <For each={labels()}>
                        {(t) => (
                          <button
                            class="ux-pill"
                            dir="auto"
                            onClick={() => setTag(String(t))}
                          >
                            {String(t)}
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>
                </article>
              );
            }}
          </For>
        </div>
        <div ref={sentinel}></div>
        <Show when={failed()}>
          <button
            class="ux-secondary-action"
            onClick={() => reload(n => n + 1)}
          >
            Retry
          </button>
        </Show>
      </section>
      <div class="notebook-tag-slot">{filter()}</div>
      <Show when={trigger()}>
        {(el) => (
          <Portal mount={el()}>
            <button
              class="notebook-filter-button ux-secondary-action"
              aria-expanded={mobileOpen()}
              aria-controls="notebook-mobile-tags"
              onClick={() => setMobileOpen(!mobileOpen())}
            >
              Filters
            </button>
            <div id="notebook-mobile-tags" hidden={!mobileOpen()}>
              {filter()}
            </div>
          </Portal>
        )}
      </Show>
      <dialog
        ref={dialog}
        class="ui-dialog notebook-help"
        onClose={() => setHelpOpen(false)}
        aria-label="Taking notes"
      >
        <DialogHeading closeLabel="Close help" onClose={() => dialog.close()}>
          Taking notes
        </DialogHeading>
        <Show when={helpOpen()}><Suspense><NoteFormatHelp /></Suspense></Show>
      </dialog>
      <Show when={renameFrom()}>{initial => <NoteTagRenameDialog initial={initial()} tags={tags()}
        close={() => setRenameFrom("")} rename={async (old,name) => {
          const message = await p.renameTag(old,name);
          if (normalize(tag()) === normalize(old)) setTag(name);
          setStatus(message);
        }} />}</Show>
      <Show when={prompt()}>
        <ReaderSignInPrompt
          close={() => setPrompt(false)}
          reason="to take notes."
        />
      </Show>
    </main>
  );
}

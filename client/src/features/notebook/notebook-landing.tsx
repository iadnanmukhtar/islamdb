import { PageMetadata } from "../../shared/page-metadata";
import { CountPill } from "../../shared/count-pill";
import {
  createEffect,
  createMemo,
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
import { cacheNotes } from "./notebook-cache";
import markdownHelp from "../../shared/markdown-help.html?raw";
import help from "./notebook-help.html?raw";

const general: Row = {
  source_url: "/notebook",
  source_key: "general",
  source_title: "General note",
  markdown: "",
  version: 0,
};
const normalize = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

function excerpt(note: Row) {
  let text = note.markdown;
  if (typeof note.html === "string") {
    const body = new DOMParser().parseFromString(note.html, "text/html").body;
    body.querySelectorAll("button").forEach((button) => button.remove());
    body
      .querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,tr,br")
      .forEach((el) => el.append(" "));
    text = body.textContent;
  }
  text = (text || "").replace(/\s+/g, " ").trim();
  if (text.length > 220) return text.slice(0, 220).trimEnd() + "…";
  return (
    text || (note.source_key === "general" ? "Create a new private note." : "")
  );
}

export function NotebookLanding(p: {
  revision?: number;
  owner: string;
  theme: string;
  localNotes: Row[];
  filters: { query: string; tag: string };
  open: (note?: Row) => void;
}) {
  const [query, setQuery] = createSignal(p.filters.query),
    [tag, setTag] = createSignal(p.filters.tag);
  onCleanup(() => {
    p.filters.query = query();
    p.filters.tag = tag();
  });
  const [notes, setNotes] = createSignal<Row[]>([]),
    [tags, setTags] = createSignal<Row[]>([]);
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
  let request = 0,
    offset = 0,
    skipped = 0,
    more = false,
    loading = false;
  const visible = createMemo(() => {
    const drafts = signed()
      ? p.localNotes.filter(
          (n) =>
            (n.dirty || !online()) &&
            normalize([n.title, n.markdown, n.source_title].join(" ")).includes(
              normalize(query().trim()),
            ) &&
            (!tag().trim() ||
              (n.hashtags || n.tags || []).some(
                (t: string) =>
                  normalize(t) === normalize(tag().trim().replace(/^#/, "")),
              )),
        )
      : [];
    const keys = new Set(drafts.map((n) => n.source_key));
    const result = [
      ...drafts,
      ...notes().filter((n) => !keys.has(n.source_key)),
    ];
    return result.length || query().trim() || tag().trim() || status()
      ? result
      : [general];
  });
  async function load(append = false) {
    if (!signed() || (append && (loading || !more))) return;
    const id = ++request;
    loading = true;
    setFailed(false);
    if (!append) {
      offset = 0;
      skipped = 0;
      more = false;
      setNotes([]);
      setReady(false);
    }
    setStatus("Loading…");
    try {
      const result = await json(
        "/notebook?" +
          new URLSearchParams({
            offset: String(offset),
            q: query().trim(),
            tag: tag().trim(),
          }),
      );
      if (id !== request) return;
      if (!Array.isArray(result.notes))
        throw Error("The notebook returned an unreadable list. Please retry.");
      const readable = result.notes.filter(
        (n: Row) =>
          typeof n?.source_key === "string" && typeof n.markdown === "string",
      );
      await cacheNotes(p.owner, readable);
      if (id !== request) return;
      skipped += result.notes.length - readable.length;
      const missing = skipped + (Number(result.skipped) || 0);
      offset += result.notes.length;
      more = result.hasMore && result.notes.length > 0;
      setNotes((n) => (append ? [...n, ...readable] : readable));
      setStatus(
        missing
          ? missing +
              (missing === 1 ? " note" : " notes") +
              " could not be loaded."
          : "",
      );
      setReady(true);
      requestAnimationFrame(checkMore);
    } catch (error) {
      if (id === request) {
        setStatus((error as Error).message);
        setFailed(true);
      }
    } finally {
      if (id === request) loading = false;
    }
  }
  function checkMore() {
    if (
      sentinel?.isConnected &&
      !failed() &&
      sentinel.getBoundingClientRect().top < innerHeight + 300
    )
      void load(true);
  }
  createEffect(() => {
    const owner = p.owner;
    revision();
    p.revision;
    if (!owner || !signed()) return;
    let active = true;
    void json("/notebook/tags")
      .then((r) => {
        if (active) setTags(r.tags || []);
      })
      .catch(() => {});
    void json("/notebook/stats")
      .then((r) => {
        if (active && Number.isSafeInteger(r.lifetime_created)) setStats(r);
      })
      .catch(() => {});
    onCleanup(() => {
      active = false;
    });
  });
  createEffect(() => {
    const filtered = [query(), tag()].some(Boolean);
    revision();
    p.revision;
    if (!signed()) return;
    ++request;
    more = false;
    setNotes([]);
    setStatus("Loading…");
    setReady(false);
    setFailed(false);
    const timer = setTimeout(() => void load(), filtered ? 250 : 0);
    onCleanup(() => {
      clearTimeout(timer);
      ++request;
    });
  });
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
      <FilterSearch
        label="Filter by tag"
        clearLabel="Clear tag filter"
        value={tag()}
        onChange={setTag}
        disabled={!signed()}
      />
      <ul class="notebook-tag-list ux-menu-list">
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
              class="dropdown-item notebook-tag-option"
              aria-current={tag() === t.tag ? "true" : undefined}
              aria-pressed={tag() === t.tag}
              onClick={() => setTag(t.tag)}
            >
              <span class="notebook-tag-label" dir="auto">{t.tag}</span>
              <Show when={t.count != null}>
                <CountPill class="notebook-tag-count">{t.count}<span class="visually-hidden"> {t.count === 1 ? "note" : "notes"}</span></CountPill>
              </Show>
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
      <PageMetadata title="My Notebook" description="Your private reading notes" robots="noindex,nofollow" />
      <section aria-label="Private notes">
        <header class="notebook-heading ux-page-heading d-flex align-items-center justify-content-between mb-3">
          <div>
            <h1 class="ux-page-title mb-0">My Notebook</h1>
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
                  {s().lifetime_created.toLocaleString()}{" "}
                  {s().lifetime_created === 1 ? "note" : "notes"} created
                </p>
              )}
            </Show>
          </div>
          <div class="notebook-tools">
            <button type="button" class="ux-primary-action" onClick={() => signed() ? p.open() : setPrompt(true)}>
              <Icon name="plus" /> New note
            </button>
            <IconButton class="ux-secondary-action" label="Notebook help" icon="question-circle"
              onClick={() => dialog.showModal()} />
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
            Sign-in is required to take notes.
          </p>
        </Show>
        <p class="small text-muted mb-3">
          Tip: In addition to creating a general note, you can take notes on
          hadith, Quran verses, and tafsir using the <Icon name="sticky" /> note
          icon beside the content.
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
          <For each={visible()}>
            {(n) => (
              <article class="notebook-tile">
                <button
                  class="notebook-tile-open"
                  disabled={!signed()}
                  aria-describedby={signed() ? undefined : "notebook-signin"}
                  aria-label={"Open note: " + (n.title || n.source_title)}
                  onClick={() => p.open(n === general ? { ...general } : n)}
                >
                  <span class="notebook-tile-title">
                    <Icon name="sticky" />
                    <span dir="auto">{n.title || n.source_title}</span>
                  </span>
                  <span class="notebook-tile-preview" dir="auto">
                    <For
                      each={excerpt(n).split(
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
                <Show when={(n.hashtags || n.tags)?.length}>
                  <div class="notebook-tile-tags">
                    <For each={n.hashtags || n.tags}>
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
            )}
          </For>
        </div>
        <div ref={sentinel}></div>
        <Show when={failed()}>
          <button
            class="ux-secondary-action"
            onClick={() => void load(offset > 0)}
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
        aria-label="Taking notes"
      >
        <DialogHeading closeLabel="Close help" onClose={() => dialog.close()}>
          Taking notes
        </DialogHeading>
        <div
          class="notebook-help-body"
          innerHTML={help.replace("<!-- Markdown help -->", () => markdownHelp)}
        />
        <footer>
          <button class="ux-primary-action" onClick={() => dialog.close()}>
            Got it
          </button>
        </footer>
      </dialog>
      <Show when={prompt()}>
        <ReaderSignInPrompt
          close={() => setPrompt(false)}
          reason="to take notes."
        />
      </Show>
    </main>
  );
}

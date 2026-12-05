import { Portal } from "solid-js/web";
import { onMount } from "solid-js";
import { useActionMenu } from "./action-menu";
import { SourceField } from "./source-field";
import { ActionEditor } from "./action-editor";
import {
  createResource,
  createSignal,
  createUniqueId,
  For,
  Show,
  Suspense,
} from "solid-js";
import { signedInUser, accountEditMode } from "../account/google-sign-in";
import { refreshReader } from "./reader-refresh";
import { fetchApi } from "../../shared/data";
import "./content-editor.css";

export type Kind =
  | "book"
  | "heading"
  | "item"
  | "ayah"
  | "virtual"
  | "commentary"
  | "sharh"
  | "headingSharh";
type Fields = Record<string, string | null>;
const titles: Record<Kind, string> = {
  book: "book",
  heading: "heading",
  item: "passage",
  ayah: "ayah",
  virtual: "collection note",
  commentary: "commentary",
  sharh: "explanation",
  headingSharh: "heading explanation",
};
const labels: Record<string, string> = {
  body: "Text",
  body_ar_alt: "Alternate Arabic text",
  body_indopak: "Indo-Pak",
  body_warsh: "Warsh",
  intro: "Introduction",
  name: "Name",
  shortName: "Short name",
  author: "Author",
  authorShortName: "Short author name",
  title: "Title",
  chain: "Chain",
  footnote: "Footnotes",
  footnotes: "Footnotes",
  text: "Text",
  part: "Part",
  note: "Note",
};
let activeEditor: string | undefined;
export async function editSource(path: string, changes?: unknown) {
  const send = () => fetchApi(
    path,
    changes ? "PATCH" : "GET",
    changes ? { changes } : undefined,
    { cache: "no-store" },
  );
  let response = await send();
  if (!changes && response.status === 503) {
    await new Promise(resolve => setTimeout(resolve, 500));
    response = await send();
  }
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw Error(
      response.status === 503 ? "The editor is temporarily unavailable. Please try again." :
        error?.error || (response.status === 401 ? "Please sign in again to edit this content." :
          response.status === 403 ? "Administrator access required." : "Could not reach the editor."),
    );
  }
  return response.json();
}

type EditorProps = {
  kind: Kind;
  id: unknown;
  label?: string;
  action?: string;
  actionLabel?: string;
  options?: string[];
  target?: unknown;
  preset?: Record<string,string>;
  underHeading?: string;
  icon?: string;
};
export function ContentEditor(p: EditorProps) {
  return (
    <Show when={editorEnabled(p.kind, p.id)}>
      <Editor {...p} />
    </Show>
  );
}

export function editorEnabled(kind: Kind, id: unknown) {
  return (
    typeof window !== "undefined" &&
    signedInUser()?.admin === true &&
    accountEditMode() &&
    ((kind === "book" && String(id) === "0") || /^[1-9]\d*$/.test(String(id)))
  );
}
function Editor(p: EditorProps) {
  const closeMenu = useActionMenu();
  const uid = createUniqueId();
  const [tools, setTools] = createSignal(!!p.action);
  const [actionBusy, setActionBusy] = createSignal(false);
  const [committed, setCommitted] = createSignal(false);
  const [open, setOpen] = createSignal(false);
  const [group, setGroup] = createSignal("");
  const [draft, setDraft] = createSignal<Fields>({});
  const [error, setError] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [created, setCreated] = createSignal<{ kind: Kind; id: string }>();
  const path = () =>
    "/admin/content/" +
    (created()?.kind || p.kind) +
    "/" +
    (created()?.id || p.id);
  const [original, { refetch }] = createResource(
    () => open() && !tools() && path(),
    async (path) => {
      setError("");
      try {
        const fields: Fields = (await editSource(path)).fields;
        setDraft({ ...fields });
        setGroup(Object.keys(fields)[0].replace(/_en$/, ""));
        return fields;
      } catch (err) {
        setError((err as Error).message);
        return null;
      }
    },
  );
  const allFields = () => (created()?.kind || p.kind) === "item" && !tools();
  const groups = () => [
    ...new Set(
      Object.keys(original() || {}).map((key) => key.replace(/_en$/, "")),
    ),
  ];
  const changed = () =>
    Object.keys(original() || {}).filter(
      (key) => draft()[key] !== original()?.[key],
    );
  const label = () => p.actionLabel || p.label || titles[p.kind];
  let dialog: HTMLDialogElement | undefined;
  let trigger!: HTMLButtonElement;
  function close() {
    activeEditor = undefined;
    dialog?.close();
    setOpen(false);
    setCreated(undefined);
    setTools(!!p.action);
    setError("");
    setCommitted(false);
    if (!closeMenu) trigger?.focus({ preventScroll: true });
  }
  async function finish(message = "", tags?: string[]) {
    try {
      await refreshReader(undefined, tags);
      close();
      setNotice(message);
    } catch {
      setError("Saved. Retry the reader refresh.");
    }
  }
  const [notice, setNotice] = createSignal("");
  async function save() {
    setSaving(true);
    setError("");
    try {
      const result = await editSource(
        path(),
        changed().map((field) => ({
          field,
          original: original()![field],
          value: draft()[field],
        })),
      );
      setCommitted(true);
      await finish(result.refreshPending ? "Saved. Reindex queued." : "", result.cacheTags);
      setSaving(false);
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }
  return (
    <span class="content-editor" dir="ltr" lang="en">
      <button
        ref={trigger}
        class="content-editor-trigger"
        type="button"
        aria-expanded={open()}
        data-page-pending={saving() || actionBusy() || undefined}
        aria-controls={uid}
        title={p.actionLabel || "Edit " + label()}
        aria-label={p.actionLabel || "Edit " + label()}
        onClick={() => {
          if (open()) return;
          if (activeEditor && document.getElementById(activeEditor)) {
            document
              .getElementById(activeEditor)
              ?.focus({ preventScroll: true });
            return;
          }
          closeMenu?.();
          activeEditor = uid;
          setNotice("");
          setError("");
          setOpen(true);
        }}
      >
        <i class={"bi bi-" + (p.icon || "gear")} aria-hidden="true" />
        <Show when={closeMenu}><span>{p.actionLabel || "Edit " + label()}</span></Show>
      </button>
      <Show when={notice()}>
        <Portal><span class="admin-action-notice" role="status">{notice()} <button type="button" title="Dismiss" aria-label="Dismiss" onClick={() => setNotice("")}>×</button></span></Portal>
      </Show>
      <Show when={open()}>
        <Portal>
          <dialog id={uid} ref={el => { dialog = el; onMount(() => el.showModal()); }}
            class="content-editor content-editor-panel content-editor-modal"
            classList={{ "hadith-text-editor": allFields() }}
            aria-label={p.actionLabel || "Edit " + label()}
            onCancel={e => { e.preventDefault(); if (!saving() && !actionBusy()) close(); }}>
            <Suspense>
              <span class="content-editor-bar">
                <strong>{label()}</strong>
                <Show when={p.kind !== "ayah"}>
                  <button
                    type="button"
                    class="content-editor-trigger"
                    disabled={changed().length > 0 || saving() || actionBusy()}
                    title={tools() ? "Edit text" : "Editing tools"}
                    aria-label={tools() ? "Edit text" : "Editing tools"}
                    aria-pressed={tools()}
                    onClick={() => setTools(!tools())}
                  >
                    <i class={"bi bi-" + (tools() ? "pencil" : "gear")} />
                  </button>
                </Show>
                <button
                  class="content-editor-trigger"
                  type="button"
                  title="Cancel"
                  aria-label="Cancel"
                  disabled={saving() || actionBusy()}
                  onClick={close}
                >
                  <i class="bi bi-x-lg" />
                </button>
              </span>
              <Show
                when={!tools()}
                fallback={
                  <ActionEditor
                    kind={p.kind}
                    id={p.id}
                    initial={p.action} options={p.options}
                    preset={p.preset} underHeading={p.underHeading}
                    target={p.target}
                    busy={setActionBusy}
                    done={(message) => {
                      close();
                      setNotice(message);
                    }}
                    editCreated={(kind, id) => {
                      setCreated({ kind, id });
                      setTools(false);
                    }}
                  />
                }
              >
                <Show when={original.loading}>
                  <span role="status">Loading source…</span>
                </Show>
                <Show when={!original.loading && original()}>
                  <Show when={!allFields()}>
                    <label>
                      Field
                      <select
                        value={group()}
                        onChange={(e) => setGroup(e.currentTarget.value)}
                      >
                        <For each={groups()}>
                          {(key) => (
                            <option value={key}>{labels[key] || key}</option>
                          )}
                        </For>
                      </select>
                    </label>
                  </Show>
                  <For each={allFields() ? groups() : [group()]}>
                    {(name) => <fieldset class="content-editor-field-group">
                      <Show when={allFields()}><legend>{labels[name] || name}</legend></Show>
                      <span class="content-editor-fields">
                        <For
                          each={[name + "_en", name].filter((key) =>
                            Object.hasOwn(original() || {}, key),
                          )}
                        >
                          {(key) => (
                            <SourceField kind={p.kind}
                              groupLabel={allFields() ? labels[name] || name : undefined}
                              field={key}
                              value={draft()[key] || ""}
                              disabled={saving() || committed()}
                              change={(v) => setDraft({ ...draft(), [key]: v })}
                            />
                          )}
                        </For>
                      </span>
                    </fieldset>}
                  </For>
                </Show>
                <Show when={error()}>
                  <span role="alert">{error()}</span>
                  <Show when={!original() && !original.loading}>
                    <button type="button" class="btn btn-outline-secondary btn-sm" onClick={() => void refetch()}>Retry loading source</button>
                  </Show>
                </Show>
                <span class="content-editor-actions">
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    disabled={
                      committed() ||
                      !changed().length ||
                      saving() ||
                      original.loading
                    }
                    title="Save"
                    aria-label="Save"
                    onClick={save}
                  >
                    <i
                      class={"bi bi-" + (saving() ? "clock" : "check")}
                      aria-hidden="true"
                    />
                  </button>
                  <Show when={committed()}>
                    <button
                      type="button"
                      class="content-editor-trigger"
                      title="Reload"
                      aria-label="Reload"
                      onClick={() => finish()}
                    >
                      <i class="bi bi-arrow-clockwise" />
                    </button>
                  </Show>
                </span>
              </Show>
            </Suspense>
          </dialog>
        </Portal>
      </Show>
    </span>
  );
}

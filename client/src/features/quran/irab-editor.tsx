import { createSignal, Show, type JSX } from "solid-js";
import { PublishingMarkdown } from "../../shared/publishing-markdown";
import { editorEnabled, editSource } from "../admin/content-editor";
import { savedNotice, editNotice } from "../admin/save-notices";
import { refreshReader } from "../admin/reader-refresh";

type Fields = { content: string; notes: string };
export function StudyNote(p: {
  id?: string;
  text: string;
  sharedCount?: number;
  onSaved?: (content: string) => void;
  children: (text: () => string) => JSX.Element;
}) {
  const [saved, setSaved] = createSignal<string>();
  const text = () => saved() ?? p.text;
  return (
    <>
      {p.children(text)}
      <Show when={p.id}>
        {(id) => (
          <IrabEditor
            id={id()}
            note
            sharedCount={p.sharedCount}
            original={{ content: text(), notes: "" }}
            saved={(fields) => {
              setSaved(fields.content);
              p.onSaved?.(fields.content);
            }}
          />
        )}
      </Show>
    </>
  );
}

export function IrabEditor(p: {
  id: string;
  note?: boolean;
  sharedCount?: number;
  original: Fields;
  saved: (fields: Fields) => void;
}) {
  const [draft, setDraft] = createSignal<Fields>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const kind = () => (p.note ? "studyNote" : "irab");
  let baseline: Fields;
  async function save() {
    const values = draft();
    if (!values || busy()) return;
    setBusy(true);
    setError("");
    try {
      const result = await editSource(
        "/admin/content/" + kind() + "/" + p.id,
        (["content", "notes"] as const)
          .filter((field) => !p.note || field === "content")
          .map((field) => ({
            field,
            original: baseline[field],
            value: values[field],
          })),
      );
      p.saved(values);
      setDraft(undefined);
      const subject = { label: "Ayah section", record: p.id };
      savedNotice(subject, result);
      await refreshReader(undefined, result.cacheTags).catch(() =>
        editNotice(subject, "Saved. Refresh pending.", true),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Show when={editorEnabled(kind(), p.id)}>
      <div dir="ltr" lang="en" class="irab-edit">
        <Show
          when={draft()}
          fallback={
            <button
              type="button"
              class="btn btn-outline-secondary btn-sm"
              onClick={() => {
                baseline = { content: p.original.content, notes: p.original.notes };
                setError("");
                setDraft({ ...baseline });
              }}
            >
              <i class="bi bi-pencil" /> Edit section
            </button>
          }
        >
          <strong>
            Edit section{" "}
            <Show when={Number(p.sharedCount) > 1}>
              <small> · Shared across {p.sharedCount} ayat</small>
            </Show>
          </strong>
          <span>Arabic text</span>
          <PublishingMarkdown
            plainText={p.note}
            label="Arabic text"
            lang="ar"
            dir="rtl"
            disabled={busy()}
            value={draft()!.content}
            change={(content) => setDraft((d) => ({ ...d!, content }))}
          />
          <Show when={!p.note}>
            <span>Footnotes</span>
            <PublishingMarkdown
              label="Footnotes"
              lang="ar"
              dir="rtl"
              disabled={busy()}
              value={draft()!.notes}
              change={(notes) => setDraft((d) => ({ ...d!, notes }))}
            />
          </Show>
          <Show when={error()}>
            <span role="alert">{error()}</span>
          </Show>
          <div>
            <button type="button" class="btn btn-primary btn-sm" disabled={busy()} onClick={save}>
              Save
            </button>
            <button
              type="button"
              class="btn btn-link btn-sm"
              disabled={busy()}
              onClick={() => setDraft(undefined)}
            >
              Cancel
            </button>
          </div>
        </Show>
      </div>
    </Show>
  );
}

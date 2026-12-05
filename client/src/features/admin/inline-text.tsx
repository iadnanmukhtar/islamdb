import { PublishingMarkdown } from "../../shared/publishing-markdown";
import { isMarkdownField } from "./source-field";
import { refreshReader } from "./reader-refresh";
import { fetchApi } from "../../shared/data";
import { createSignal, Show, type JSX } from "solid-js";
import { editorEnabled, editSource, type Kind } from "./content-editor";

export function InlineText(p: {
  kind: Kind;
  id: unknown;
  field: string;
  children: JSX.Element;
  block?: boolean;
  explicitSave?: boolean;
  gradeId?: unknown;
  action?: string;
  label?: string;
}) {
  let original!: HTMLSpanElement,
    button!: HTMLButtonElement,
    area!: HTMLElement;
  const prose = () => isMarkdownField(p.kind, p.field);
  const passage = () => p.block || prose() || p.kind === "ayah";
  const [editing, setEditing] = createSignal(false),
    [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal(""),
    [draft, setDraft] = createSignal(""),
    [saved, setSaved] = createSignal(false);
  let passageHeight = 0;
  let baseline: string | null,
    revision = "";
  const actionPath = () => "/admin/content/actions/" + p.kind + "/" + p.id;
  const operation = () =>
    p.action || (p.gradeId ? "hdith_grade." + p.field : "");
  async function actionRequest(values?: Record<string, unknown>) {
    const response = await fetchApi(
      actionPath(),
      values ? "POST" : "GET",
      values,
      { cache: "no-store" },
    );
    const data = await response.json();
    if (!response.ok)
      throw Error(data.error || data.message || "Update failed");
    return data;
  }
  const language = () => (p.field.endsWith("_en") ? "English" : "Arabic");
  const label = () =>
    p.label ||
    "Edit " +
      language() +
      " " +
      p.field.replace(/_en$/, "").replace("body", "text");
  const path = () => "/admin/content/" + p.kind + "/" + p.id;
  async function begin() {
    if (busy()) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      if (operation()) {
        const data = await actionRequest();
        const action = data.actions.find(
          (a: { op: string; id: string }) =>
            a.op === operation() && a.id === String(p.gradeId || p.id),
        );
        if (!action) throw Error("Field unavailable");
        baseline = action.fields[0].value;
        revision = data.revision;
      } else {
        const { fields } = await editSource(path());
        if (!Object.hasOwn(fields, p.field)) throw Error("Field unavailable");
        baseline = fields[p.field];
      }
      setDraft(baseline ?? "");
      if (!original.isConnected) return;
      setBusy(false);
      passageHeight = passage() ? original.parentElement!.getBoundingClientRect().height : 0;
      setEditing(true);
      if (!passage()) area.focus({ preventScroll: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function cancel(restoreFocus = true) {
    setEditing(false);
    setError("");
    if (restoreFocus) button?.focus({ preventScroll: true });
  }
  async function finish(message: string, restoreFocus = true, tags?: string[]) {
    setBusy(true);
    try {
      await refreshReader(undefined, tags);
      setBusy(false);
      cancel(
        restoreFocus &&
          area?.parentElement?.contains(document.activeElement) === true,
      );
      setError(message);
    } catch {
      setBusy(false);
      setError("Saved. Retry the reader refresh.");
    }
  }
  async function save(restoreFocus = true) {
    if (busy() || saved()) return;
    if (draft() === (baseline ?? "")) return cancel(restoreFocus);
    setBusy(true);
    setError("");
    try {
      const result = operation()
        ? await actionRequest({
            op: operation(),
            id: String(p.gradeId || p.id),
            revision,
            original: baseline,
            values: { value: draft() },
          })
        : await editSource(path(), [
            { field: p.field, original: baseline, value: draft() },
          ]);
      setSaved(true);
      await finish(
        result.refreshPending ? "Saved. Reindex queued." : "",
        restoreFocus, result.cacheTags,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function handleKey(e: KeyboardEvent) {
    if (e.isComposing || busy()) return;
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void save();
    }
  }
  return (
    <Show
      when={
        editorEnabled(p.kind, p.id) &&
        (!p.field.startsWith("grade") || p.gradeId) &&
        !p.field.endsWith("_ur")
      }
      fallback={p.children}
    >
      <span
        class="inline-source"
        data-page-pending={(editing() && busy()) || undefined}
        onKeyDown={(e) => {
          if (editing() && !(e.target as Element).closest(".notebook-find-dialog")) handleKey(e);
        }}
        onFocusOut={(e) => {
          const field = e.currentTarget;
          if (
            p.explicitSave ||
            !editing() ||
            field.contains(e.relatedTarget as Node | null)
          )
            return;
          queueMicrotask(() => {
            if (
              field.isConnected &&
              editing() &&
              !field.contains(document.activeElement)
            )
              void save(false);
          });
        }}
        classList={{
          "inline-source-block": p.block || (editing() && passage()),
          "inline-source-editing": editing(),
        }}
      >
        <span
          class="inline-source-original"
          ref={(node) => {
            original = node;
            node.addEventListener(
              "click",
              (e) => {
                const target = e.target as Element;
                if (
                  editing() ||
                  busy() ||
                  window.getSelection()?.toString() ||
                  e.ctrlKey ||
                  e.metaKey ||
                  e.shiftKey ||
                  node.contains(
                    target.closest("button,input,select,[tabindex]"),
                  )
                )
                  return;
                if (target.closest("a") && !p.field.startsWith("title")) return;
                e.preventDefault();
                e.stopPropagation();
                void begin();
              },
              true,
            );
          }}
        >
          {p.children}
        </span>
        <Show
          when={!editing()}
          fallback={
            <>
              <Show
                when={passage()}
                fallback={
                  <span
                    role="textbox"
                    ref={(node) => {
                      area = node;
                      node.textContent = baseline ?? "";
                    }}
                    aria-label={label()}
                    lang={p.field.endsWith("_en") ? "en" : "ar"}
                    dir={
                      p.action
                        ? "auto"
                        : p.field.endsWith("_en")
                          ? "ltr"
                          : "rtl"
                    }
                    contentEditable={saved() ? false : "plaintext-only"}
                    tabindex="0"
                    onBeforeInput={(e) => {
                      if (busy() || saved()) e.preventDefault();
                    }}
                    onInput={(e) => setDraft(e.currentTarget.innerText)}
                  />
                }
              >
                <span class="inline-source-surface" style={{ "min-height": passageHeight + "px" }}>
                    <PublishingMarkdown plainText={!prose()} label={label()} value={draft()} change={setDraft} autofocus inputRef={el => area = el}
                      disabled={busy() || saved()} lang={language() === "English" ? "en" : "ar"}
                      dir={p.action ? "auto" : language() === "English" ? "ltr" : "rtl"} />
                </span>
              </Show>
              <span class="inline-source-tools" dir="ltr">
                <button
                  type="button"
                  title={saved() ? "Reload" : "Save"}
                  aria-label={saved() ? "Reload" : "Save"}
                  disabled={busy()}
                  onClick={() => (saved() ? finish("") : save())}
                >
                  <i
                    class={"bi bi-" + (saved() ? "arrow-clockwise" : "check")}
                  />
                </button>
                <button
                  type="button"
                  title="Cancel"
                  aria-label="Cancel"
                  disabled={busy()}
                  onClick={() => cancel()}
                >
                  <i class="bi bi-x-lg" />
                </button>
              </span>
            </>
          }
        >
          <button
            ref={button}
            class="inline-source-pencil"
            type="button"
            title={label()}
            aria-label={label()}
            disabled={busy()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void begin();
            }}
          >
            <i class="bi bi-pencil" />
          </button>
        </Show>
        <Show when={error()}>
          <span
            class="inline-source-error"
            role={saved() && !editing() ? "status" : "alert"}
          >
            {error()}
          </span>
        </Show>
      </span>
    </Show>
  );
}

import { PublishingMarkdown } from "../../shared/publishing-markdown";
import { SourceLookup } from "./source-lookup";
import { ReferencePicker } from "./reference-picker";
import {
  createEffect,
  untrack,
  createResource,
  createSignal,
  For,
  Show,
} from "solid-js";
import { refreshReader } from "./reader-refresh";
import { fetchApi, json, type Row } from "../../shared/data";

type Field = {
  key: string;
  label: string;
  value: string;
  type?: string;
  options?: { value: string; label: string; heading?: string }[];
};
type Action = {
  op: string;
  id: string;
  label: string;
  destructive?: boolean;
  fields: Field[];
};
export function ActionEditor(p: {
  kind: string;
  id: unknown;
  initial?: string;
  options?: string[];
  target?: unknown;
  preset?: Record<string, string>;
  underHeading?: string;
  editCreated: (kind: "sharh" | "headingSharh" | "heading", id: string) => void;
  done: (message: string) => void;
  busy: (value: boolean) => void;
}) {
  const path = () => "/admin/content/actions/" + p.kind + "/" + p.id;
  const [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [saved, setSaved] = createSignal(false);
  const [selected, choose] = createSignal(""),
    [values, setValues] = createSignal<Record<string, string>>({});
  const [data] = createResource(path, async (path) => {
    try {
      const r = await fetchApi(path, "GET", undefined, { cache: "no-store" });
      if (!r.ok) throw Error("Could not load editing tools.");
      return (await r.json()) as { actions: Action[]; revision: string };
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  });
  const key = (a: Action) => a.op + "/" + a.id;
  const action = () => data()?.actions.find((a) => key(a) === selected());
  const [lookupQuery, setLookupQuery] = createSignal("");
  const [chosenBook, setChosenBook] = createSignal<number>();
  const [pairedGrader, setPairedGrader] = createSignal<string>();
  const lookupType = () => {
    const op = action()?.op || "";
    if (/^hdith_(toc_)?sharh\.(add|title|title_en)$/.test(op)) return "sharh";
    if (
      /^hdith_metadata\.narrator(_en)?$/.test(op) ||
      op === "hdith_narrator.add"
    )
      return "narrator";
    return /^hdith_grade\.grader(_en)?$/.test(op) ? "grader" : "";
  };
  function selectSuggestion(row: Row) {
    const a = action();
    if (!a) return;
    const english = a.op.endsWith("_en");
    const fields = { ...values(), value: english ? row.english : row.arabic };
    for (const k of ["pairedSharhTitle", "pairedNarrator"])
      if (k in fields)
        Object.assign(fields, { [k]: english ? row.arabic : row.english });
    setValues(fields);
    setChosenBook(row.id);
    setPairedGrader(
      lookupType() === "grader"
        ? english
          ? row.arabic
          : row.english
        : undefined,
    );
    setLookupQuery("");
  }
  const [itemSearch, setItemSearch] = createSignal("");
  function scopedItems(f: Field, term: string) {
    return (f.options || []).filter(
      (o) =>
        o.heading === p.underHeading &&
        o.label.toLowerCase().includes(term.trim().toLowerCase()),
    );
  }
  function pick(v: string) {
    setChosenBook(undefined);
    setPairedGrader(undefined);
    setLookupQuery("");
    choose(v);
    setError("");
    const defaults = Object.fromEntries(
      (action()?.fields || []).map((f) => [f.key, f.value]),
    );
    const item = action()?.fields.find((f) => f.key === "itemId");
    if (p.underHeading && item)
      defaults.itemId = scopedItems(item, "")[0]?.value || "";
    setItemSearch("");
    setValues({ ...defaults, ...p.preset });
  }
  createEffect(() => {
    const initial = data()?.actions.find(
      (a) => a.op === p.initial && a.id === String(p.target ?? p.id),
    );
    if (initial) untrack(() => pick(key(initial)));
  });
  function update(f: Field, v: string) {
    setValues({ ...values(), [f.key]: v });
    if (lookupType()) {
      setLookupQuery(v);
      setChosenBook(undefined);
      setPairedGrader(undefined);
    }
  }
  const [preview] = createResource(
    () => {
      const v = values();
      return (
        [
          "toc.passageRange",
          "toc.subsectionRange",
          "toc.subsectionAdd",
          "toc.sectionAdd",
        ].includes(action()?.op || "") &&
        /^\d+$/.test(v.startAyah) && /^\d+$/.test(v.endAyah) &&
        +v.endAyah >= +v.startAyah &&
        +v.endAyah <= 286 &&
        "/admin/content/preview/" + p.id + "/" + v.startAyah + "/" + v.endAyah
      );
    },
    async (path) => json(path).catch(() => []) as Promise<Row[]>,
  );
  async function submit(referenceId?: number) {
    const a = action();
    if (!a || busy() || (a.destructive && !window.confirm(a.label + "?")))
      return;
    setBusy(true);
    p.busy(true);
    setError("");
    try {
      const r = await fetchApi(path(), "POST", {
        op: a.op,
        id: a.id,
        revision: data()?.revision,
        values: values(),
        referenceId,
        sharhBookId: chosenBook(),
        pairedBilingualValue: pairedGrader(),
      });
      const result = await r.json();
      if (!r.ok || (result.code && result.code !== 200))
        throw Error(result.error || result.message || "Update failed");
      setSaved(true);
      try {
        await refreshReader();
      } catch (error) {
        if (
          (error as { status?: number }).status === 404 &&
          result.redirect &&
          /^\/(?!\/)/.test(result.redirect)
        ) {
          location.assign(result.redirect);
          return;
        }
        throw error;
      }
      if (result.createdSharhId)
        p.editCreated(
          a.op.startsWith("hdith_toc_") ? "headingSharh" : "sharh",
          String(result.createdSharhId),
        );
      else if (
        ["toc.commentaryArticleAdd", "toc.commentarySurahEnsure"].includes(
          a.op,
        ) &&
        result.value?.id
      )
        p.editCreated("heading", String(result.value.id));
      else
        p.done(
          result.refreshPending || result.warning
            ? result.message || "Saved. Reindex queued."
            : "",
        );
    } catch (e) {
      setError(
        saved() ? "Saved. Retry the reader refresh." : (e as Error).message,
      );
    } finally {
      setBusy(false);
      p.busy(false);
    }
  }
  return (
    <span class="content-editor-operations">
      <Show when={data.loading}>
        <span role="status">Loading…</span>
      </Show>
      <Show
        when={
          data() &&
          (p.options || !p.initial ||
            (p.initial.startsWith("structure.") &&
              !p.preset &&
              !p.underHeading) ||
            !action())
        }
      >
        <label>
          Action
          <select aria-label="Action"
            value={selected()}
            disabled={busy() || saved()}
            onChange={(e) => pick(e.currentTarget.value)}
          >
            <option value="">Select action</option>
            <For each={data()?.actions.filter(a => !p.options || (a.id === String(p.target ?? p.id) && p.options.includes(a.op)))}>
              {(a) => <option value={key(a)}>{a.label}</option>}
            </For>
          </select>
        </label>
      </Show>
      <Show when={action()} keyed>
        {(a) => (
          <>
            <Show when={p.underHeading}>
              <label>
                Find item by reference
                <input
                  type="search"
                  value={itemSearch()}
                  onInput={(e) => {
                    const term = e.currentTarget.value;
                    setItemSearch(term);
                    const item = a.fields.find((f) => f.key === "itemId");
                    if (item)
                      update(item, scopedItems(item, term)[0]?.value || "");
                  }}
                />
              </label>
            </Show>
            <For
              each={a.fields.filter((f) => !p.preset || !(f.key in p.preset))}
            >
              {(f) => (
                <Show
                  when={f.type !== "reference"}
                  fallback={
                    <ReferencePicker
                      label={f.label}
                      value={values()[f.key] || ""}
                      disabled={busy() || saved()}
                      exclude={
                        p.kind === "item" ? String(p.id) : data()?.revision
                      }
                      change={(v) => update(f, v)}
                      select={(v, id) => {
                        update(f, v);
                        void submit(id);
                      }}
                    />
                  }
                >
                  <label>
                    {f.label}
                    <Show
                      when={f.options}
                      fallback={
                        <Show
                          when={f.type === "textarea"}
                          fallback={
                            <input
                              type={f.type || "text"}
                              value={values()[f.key] || ""}
                              dir="auto"
                              disabled={busy() || saved()}
                              onInput={(e) => update(f, e.currentTarget.value)}
                            />
                          }
                        >
                            <PublishingMarkdown label={f.label} value={values()[f.key] || ""} change={v => update(f, v)}
                              disabled={busy() || saved()} dir="auto" lang={a.op.startsWith("newCommentary.") ? a.op.slice("newCommentary.".length) : undefined} />
                        </Show>
                      }
                    >
                      <Show
                        when={f.type === "order"}
                        fallback={
                          <select
                            multiple={f.type === "multiple"}
                            disabled={busy() || saved()}
                            onChange={(e) => {
                              update(
                                f,
                                [...e.currentTarget.selectedOptions]
                                  .map((o) => o.value)
                                  .join(","),
                              );
                              if (
                                !a.destructive &&
                                a.fields.length === 1 &&
                                f.type !== "multiple" &&
                                !a.op.startsWith("structure.")
                              )
                                void submit();
                            }}
                          >
                            <For
                              each={
                                p.underHeading && f.key === "itemId"
                                  ? scopedItems(f, itemSearch())
                                  : f.options
                              }
                            >
                              {(o) => (
                                <option
                                  value={o.value}
                                  selected={
                                    f.type === "multiple"
                                      ? (values()[f.key] || "")
                                          .split(",")
                                          .includes(o.value)
                                      : values()[f.key] === o.value
                                  }
                                >
                                  {o.label}
                                </option>
                              )}
                            </For>
                          </select>
                        }
                      >
                        <span class="content-editor-order">
                          <For each={(values()[f.key] || "").split(",")}>
                            {(id, i) => (
                              <span>
                                {f.options?.find((o) => o.value === id)?.label}
                                <For each={[-1, 1]}>
                                  {(step) => (
                                    <button
                                      type="button"
                                      title={step < 0 ? "Move up" : "Move down"}
                                      aria-label={
                                        step < 0 ? "Move up" : "Move down"
                                      }
                                      class="content-editor-trigger"
                                      disabled={
                                        busy() ||
                                        saved() ||
                                        i() + step < 0 ||
                                        i() + step >= (f.options?.length || 0)
                                      }
                                      onClick={() => {
                                        const ordered =
                                          values()[f.key].split(",");
                                        const pos = i(),
                                          next = pos + step;
                                        [ordered[pos], ordered[next]] = [
                                          ordered[next],
                                          ordered[pos],
                                        ];
                                        update(f, ordered.join(","));
                                      }}
                                    >
                                      <i
                                        class={
                                          "bi bi-chevron-" +
                                          (step < 0 ? "up" : "down")
                                        }
                                      />
                                    </button>
                                  )}
                                </For>
                              </span>
                            )}
                          </For>
                        </span>
                      </Show>
                    </Show>
                  </label>
                </Show>
              )}
            </For>
            <Show when={lookupType()}>
              <SourceLookup
                type={lookupType()}
                query={lookupQuery()}
                select={selectSuggestion}
              />
            </Show>
            <Show when={preview()?.length}>
              <div class="quran-range-preview">
                <div lang="ar" dir="rtl">
                  {preview()
                    ?.map((r) => r.body)
                    .join(" ")}
                </div>
                <div lang="en">
                  {preview()
                    ?.map((r) => r.body_en)
                    .join(" ")}
                </div>
              </div>
            </Show>
            <button
              type="button"
              class={
                "content-editor-icon btn btn-sm " +
                (a.destructive ? "btn-outline-danger" : "btn-primary")
              }
              title={a.label}
              aria-label={a.label}
              disabled={
                busy() || saved() || (!!p.underHeading && !values().itemId)
              }
              onClick={() => void submit()}
            >
              <i
                class={"bi bi-" + (a.destructive ? "trash" : "check")}
                aria-hidden="true"
              />
            </button>
          </>
        )}
      </Show>
      <Show when={busy()}>
        <span role="status">Saving…</span>
      </Show>
      <Show when={error()}>
        <span role="alert">{error()}</span>
      </Show>
      <Show when={saved()}>
        <button
          type="button"
          title="Reload"
          aria-label="Reload"
          class="content-editor-trigger"
          onClick={() =>
            refreshReader()
              .then(() => p.done(""))
              .catch(() => setError("Saved. Retry the reader refresh."))
          }
        >
          <i class="bi bi-arrow-clockwise" />
        </button>
      </Show>
    </span>
  );
}

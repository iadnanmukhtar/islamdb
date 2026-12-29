import { BrowserTitle } from "../shared/browser-title";
import { editNotice, savedNotice } from "../features/admin/save-notices";
import { Meta } from "@solidjs/meta";
import {
  createEffect,
  createResource,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { signedInUser } from "../features/account/google-sign-in";
import { refreshReader } from "../features/admin/reader-refresh";
import { json, type Row } from "../shared/data";
import "../features/admin/content-editor.css";

const dictionaries = [
  ["aliases", "Book aliases"],
  ["legacy", "Legacy graders"],
  ["narrator", "Narrators"],
  ["attribution", "Attributions"],
  ["chain_classification", "Chain classifications"],
  ["grader", "Graders"],
  ["grade", "Grades"],
];
const labels: Record<string, string> = {
  alias: "Alias",
  value_ar: "Arabic",
  value_en: "English",
  shortName: "Arabic short name",
  shortName_en: "English short name",
  name: "Arabic full name",
  name_en: "English full name",
};
const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[أإآٱ]/g, "ا")
    .toLowerCase();

function CatalogManager() {
  const [type, setType] = createSignal("aliases"),
    [query, setQuery] = createSignal("");
  const [bookType, setBookType] = createSignal(""),
    [term, setTerm] = createSignal("");
  const [record, setRecord] = createSignal<Row>(),
    [draft, setDraft] = createSignal<Row>({});
  const [mergeRows, setMergeRows] = createSignal<Row[]>([]);
  const [busy, setBusy] = createSignal(false);
  const pairs = () => !["legacy", "aliases"].includes(type());
  const base = () => "/admin/content/catalog/" + type();
  createEffect(() => {
    const typed = query().trim();
    const timer = setTimeout(() => setTerm(typed), 160);
    onCleanup(() => clearTimeout(timer));
  });
  const [entries, { refetch }] = createResource(
    () => base() + (pairs() ? "?q=" + encodeURIComponent(term()) : ""),
    async (path) => {
      try {
        return { rows: (await json(path)) as Row[] };
      } catch (e) {
        return { rows: [], error: (e as Error).message };
      }
    },
  );
  const fields = () =>
    pairs()
      ? ["value_ar", "value_en"]
      : type() === "aliases"
        ? ["alias"]
        : ["shortName", "shortName_en", "name", "name_en"];
  const visible = () =>
    (entries()?.rows || []).filter(
      (r) =>
        pairs() ||
        ((!bookType() || r.type === bookType()) &&
          normalize(
            [
              r.alias,
              r.title,
              r.name,
              r.name_en,
              r.shortName_en,
              r.shortName,
            ].join(" "),
          ).includes(normalize(query()))),
    );
  function select(row?: Row) {
    setRecord(row);
    setDraft(row ? { ...row } : {});
  }
  function switchType(next: string) {
    setType(next);
    setQuery("");
    setTerm("");
    setBookType("");
    setMergeRows([]);
    select();
  }
  function toggle(row: Row) {
    setMergeRows((items) =>
      items.some((r) => r.key === row.key)
        ? items.filter((r) => r.key !== row.key)
        : [...items, row],
    );
  }
  async function write(command: string) {
    if (busy() || !record()) return;
    if (
      command !== "save" &&
      !confirm(
        command === "merge"
          ? "Merge selected pairs into this pair?"
          : "Remove this pair?",
      )
    )
      return;
    setBusy(true);
    const subject = {
      label: dictionaries.find(([key]) => key === type())![1],
      record: String(record()!.id ?? record()!.key ?? "new record"),
    };
    try {
      const r = record()!,
        d = draft();
      const body =
        type() === "aliases"
          ? { id: r.id, value: d.alias }
          : type() === "legacy"
            ? { id: r.id ?? "new", grader: d }
            : {
                valueAr: d.value_ar,
                valueEn: d.value_en,
                originalAr: r.value_ar,
                originalKey: r.key,
                mergeKeys: mergeRows().map((v) => v.key),
                targetKey: r.key,
              };
      const result = await json(base() + "/" + command, "POST", body);
      if (result.code !== 200) throw Error(result.message || "Update failed");
      savedNotice(subject, result);
      void refreshReader(undefined, result.cacheTags).catch(() => editNotice(subject, "Saved. Reader refresh failed.", true));
      setMergeRows([]);
      select();
      void Promise.resolve(refetch()).then(list => {
        if (list?.error) editNotice(subject, "Saved. List refresh failed.", true);
      }).catch(() => editNotice(subject, "Saved. List refresh failed.", true));
    } catch (e) {
      editNotice(subject, (e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main class="container py-3 catalog-admin">
      <h1>Administration</h1>
      <a href="/books?sharh">Sharḥ books</a>
      <fieldset disabled={busy()} class="catalog-admin-fields">
        <select
          aria-label="Manage"
          class="form-select"
          onChange={(e) => switchType(e.currentTarget.value)}
        >
          <For each={dictionaries}>
            {([key, title]) => <option value={key}>{title}</option>}
          </For>
        </select>
        <input
          type="search"
          class="form-control"
          aria-label="Search records"
          placeholder="Search Arabic or English"
          dir="auto"
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
        <Show when={type() === "aliases"}>
          <select
            class="form-select"
            aria-label="Book type"
            onChange={(e) => setBookType(e.currentTarget.value)}
          >
            <option value="">All book types</option>
            <For each={[...new Set(entries()?.rows.map((r) => r.type))]}>
              {(t) => <option>{t}</option>}
            </For>
          </select>
        </Show>
        <Show when={type() !== "aliases"}>
          <button
            type="button"
            class="content-editor-trigger"
            title="Add record"
            aria-label="Add record"
            onClick={() => select({})}
          >
            <i class="bi bi-plus" />
          </button>
        </Show>
        <div class="catalog-admin-list">
          <For
            each={visible()}
            fallback={
              <small>
                {entries.loading
                  ? "Loading…"
                  : entries()?.error ||
                    (type() === "narrator" && term().length < 2
                      ? "Enter two letters to search narrators."
                      : "No matches.")}
              </small>
            }
          >
            {(r) => (
              <div class="catalog-admin-row">
                <Show when={pairs()}>
                  <input
                    type="checkbox"
                    aria-label={"Select for merge: " + r.value_ar}
                    checked={mergeRows().some((v) => v.key === r.key)}
                    onChange={() => toggle(r)}
                  />
                </Show>
                <button
                  type="button"
                  class="btn btn-sm text-start"
                  onClick={() => select(r)}
                >
                  {[
                    r.value_ar || r.shortName,
                    r.value_en || r.shortName_en,
                    r.alias,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </button>
              </div>
            )}
          </For>
        </div>
        <Show when={record()}>
          <div class="catalog-admin-fields">
            <For each={fields()}>
              {(f) => (
                <label>
                  {labels[f]}
                  <input
                    class="form-control"
                    dir={
                      ["value_ar", "name", "shortName"].includes(f)
                        ? "rtl"
                        : "ltr"
                    }
                    disabled={
                      type() === "aliases" && record()?.type === "quran"
                    }
                    value={draft()[f] || ""}
                    onInput={(e) =>
                      setDraft({ ...draft(), [f]: e.currentTarget.value })
                    }
                  />
                </label>
              )}
            </For>
            <div class="content-editor">
              <button
                type="button"
                class="content-editor-trigger"
                title="Save"
                aria-label="Save"
                disabled={type() === "aliases" && record()?.type === "quran"}
                onClick={() => write("save")}
              >
                <i class="bi bi-check" />
              </button>
              <Show when={pairs() && record()?.key}>
                <button
                  type="button"
                  class="content-editor-trigger"
                  title="Remove pair"
                  aria-label="Remove pair"
                  onClick={() => write("delete")}
                >
                  <i class="bi bi-trash" />
                </button>
                <Show
                  when={
                    mergeRows().length > 1 &&
                    mergeRows().some((r) => r.key === record()?.key)
                  }
                >
                  <button
                    type="button"
                    class="content-editor-trigger"
                    title="Merge selected into this pair"
                    aria-label="Merge selected into this pair"
                    onClick={() => write("merge")}
                  >
                    <i class="bi bi-intersect" />
                  </button>
                </Show>
              </Show>
            </div>
          </div>
        </Show>
      </fieldset>
      <span role="status">{busy() && "Saving…"}</span>
    </main>
  );
}
export default function Admin() {
  return (
    <>
      <BrowserTitle value="Administration" brand="IslamDB" />
      <Meta name="robots" content="noindex,nofollow" />
      <Show
        when={signedInUser()?.admin === true}
        fallback={<p class="container py-3">Administrator access required.</p>}
      >
        <CatalogManager />
      </Show>
    </>
  );
}

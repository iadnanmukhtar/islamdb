import { actionResult } from "./action-result";
import { editNotice, savedNotice } from "./save-notices";
import { useActionMenu } from "./action-menu";
import { Show, createSignal } from "solid-js";
import { fetchApi } from "../../shared/data";
import { editorEnabled, type Kind } from "./content-editor";
import { refreshReader } from "./reader-refresh";

export function RecordAction(p: {
  kind: Kind;
  id: unknown;
  op: string;
  label: string;
  icon: string;
  target?: unknown;
  preset?: Record<string, string>;
  reference?: string;
  referenceId?: number;
  removedFallback?: string;
  confirmation?: string;
}) {
  const closeMenu = useActionMenu();
  const [busy, setBusy] = createSignal(false);
  async function run() {
    if (busy()) return;
    closeMenu?.();
    setBusy(true);
    const subject = { label: p.label, record: p.kind + " " + p.id };
    let committed = false;
    try {
      const path = "/admin/content/actions/" + p.kind + "/" + p.id;
      const response = await fetchApi(path);
      if (!response.ok) throw Error("Could not load action.");
      const { revision, actions } = await response.json();
      const action = actions.find(
        (a: { op: string; id: string }) =>
          a.op === p.op && a.id === String(p.target ?? p.id),
      );
      if (!action) throw Error("Action unavailable.");
      if (
        action.destructive &&
        !window.confirm(p.confirmation || action.label + "?")
      )
        return;
      const values = Object.fromEntries(
        action.fields.map((f: { key: string; value: string }) => [
          f.key,
          f.value,
        ]),
      );
      Object.assign(values, p.preset);
      if (p.reference !== undefined) values.reference = p.reference;
      const write = await fetchApi(path, "POST", {
        op: p.op,
        id: action.id,
        revision,
        referenceId: p.referenceId,
        values,
      });
      const result = await actionResult(write);
      if (!write.ok || (result.code && result.code !== 200))
        throw Error(result.error || result.message || "Action failed.");
      committed = true;
      savedNotice(subject, result);
      try {
        const pair = p.referenceId
          ? String(p.id) + "-" + p.referenceId
          : undefined;
        await refreshReader(
          result,
          pair ? '[data-similar-pair="' + CSS.escape(pair) + '"]' : undefined,
        );
      } catch (error) {
        if (
          (error as { status?: number }).status === 404 &&
          p.removedFallback
        ) {
          location.assign(p.removedFallback);
          return;
        }
        throw error;
      }

    } catch (e) {
      editNotice(subject,
        committed ? "Saved. Reader refresh failed." : (e as Error).message, true,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Show when={editorEnabled(p.kind, p.id)}>
      <span class="content-editor">
        <button
          class="content-editor-trigger"
          type="button"
          title={p.label}
          aria-label={p.label}
          aria-busy={busy()}
          data-page-pending={busy() || undefined}
          disabled={busy()}
          onClick={run}
        >
          <i
            class={"bi bi-" + (busy() ? "clock" : p.icon)}
            aria-hidden="true"
          />
          <Show when={closeMenu}><span>{p.label}</span></Show>
        </button>
      </span>
    </Show>
  );
}

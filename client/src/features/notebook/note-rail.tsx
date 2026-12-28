import { createSignal, onCleanup, Show, type ParentProps } from "solid-js";
import { Icon } from "../../shared/icon";
import { followCurrentHeading } from "../../shared/follow-current-heading";
import { NoteRailSize } from "./note-rail-size";

export type Rail = "recent" | "outline";
export const railLabels = { recent: "Recent notes", outline: "On this note" };

export function NoteRail(p: ParentProps<{ side: Rail; mobile: boolean; refresh?: () => Promise<void> }>) {
  const [expanded, setExpanded] = createSignal(true);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  async function refresh() {
    if (!p.refresh || busy()) return;
    setBusy(true);
    setError("");
    try {
      await p.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t refresh recent notes. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const visible = () => p.mobile || expanded();
  const outline = p.side === "outline";
  let drawer: HTMLDialogElement | undefined;
  onCleanup(() => drawer?.close());
  const openChevron = outline ? "chevron-right" : "chevron-left";
  const closedChevron = outline ? "chevron-left" : "chevron-right";
  const Contents = () => (
    <aside
      ref={element => { if (outline) followCurrentHeading(element); }}
      class="notebook-note-rail ux-menu-list"
      classList={{"notebook-heading-rail": outline, "notebook-rail-closed": !visible()}}
    >
      <div class="notebook-rail-header">
        <button class="notebook-rail-heading"
          aria-label={(p.mobile ? "Close " : "") + railLabels[p.side]}
          aria-expanded={p.mobile ? undefined : expanded()}
          onClick={() => p.mobile ? drawer?.close() : setExpanded(!expanded())}>
          <Icon name={visible() ? openChevron : closedChevron} />
          <span>{railLabels[p.side]}</span>
        </button>
        <Show when={visible() && p.refresh}>
          <button class="notebook-rail-refresh" aria-label="Refresh recent notes" title="Refresh recent notes"
            disabled={busy()} aria-busy={busy()} onClick={refresh}>
            <Icon name="arrow-clockwise" />
          </button>
        </Show>
      </div>
      <Show when={visible()}>
        <Show when={error()}><p class="small" role="alert">{error()}</p></Show>
        {p.children}
      </Show>
    </aside>
  );
  const Panel = () => <>
    <Contents />
    <Show when={visible()}><NoteRailSize side={p.side} mobile={p.mobile} /></Show>
  </>;
  return <Show when={p.mobile} fallback={
    <div class="notebook-rail-frame" data-side={p.side} classList={{"is-collapsed":!expanded()}}>
      <Panel />
    </div>
  }>
    <dialog ref={drawer} class="notebook-drawer" data-side={p.side}
      aria-label={railLabels[p.side]}
      onCancel={e => e.stopPropagation()}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <Panel />
    </dialog>
  </Show>;
}

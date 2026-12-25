import { createSignal, onCleanup, Show, type ParentProps } from "solid-js";
import { Icon } from "../../shared/icon";
import { followCurrentHeading } from "../../shared/follow-current-heading";
import { NoteRailSize } from "./note-rail-size";

export type Rail = "recent" | "outline";
export const railLabels = { recent: "Recent notes", outline: "On this note" };

export function NoteRail(p: ParentProps<{ side: Rail; mobile: boolean }>) {
  const [expanded, setExpanded] = createSignal(true);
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
      <button class="notebook-rail-heading"
        aria-label={(p.mobile ? "Close " : "") + railLabels[p.side]}
        aria-expanded={p.mobile ? undefined : expanded()}
        onClick={() => p.mobile ? drawer?.close() : setExpanded(!expanded())}>
        <Icon name={visible() ? openChevron : closedChevron} />
        <span>{railLabels[p.side]}</span>
      </button>
      <Show when={visible()}>
        {p.children}
        <Show when={!p.mobile}><NoteRailSize side={p.side} /></Show>
      </Show>
    </aside>
  );
  return <Show when={p.mobile} fallback={<Contents />}>
    <dialog ref={drawer} class="notebook-drawer" data-side={p.side}
      aria-label={railLabels[p.side]}
      onCancel={e => e.stopPropagation()}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <Contents />
    </dialog>
  </Show>;
}

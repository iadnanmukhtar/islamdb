import type { JSX } from "solid-js";

export function DialogHeading(p: {
  children?: JSX.Element;
  customHeading?: JSX.Element;
  closeLabel?: string;
  disabled?: boolean;
  titleId?: string;
  bootstrap?: boolean;
  autofocus?: boolean;
  onClose: () => void;
}) {
  return (
    <header class={p.bootstrap ? "modal-header" : "ui-dialog-heading"}>
      {p.customHeading ?? <h2 id={p.titleId} class={p.bootstrap ? "modal-title" : undefined}>{p.children}</h2>}
      <button type="button" class="btn-close" disabled={p.disabled} aria-label={p.closeLabel || "Close"} autofocus={p.autofocus}
        onClick={p.onClose} />
    </header>
  );
}

import { Show, type JSX } from "solid-js";
import { Icon } from "./icon";

export function DialogPageControls(p: {
  label: string;
  href: string;
  children?: JSX.Element;
  afterLink?: JSX.Element;
  autofocus?: boolean;
  onClose: () => void;
}) {
  return (
    <nav class="ui-dialog-page-controls" aria-label={p.label}>
      {p.children}
      <a class="btn btn-sm btn-outline-secondary" href={p.href} aria-label="Open full page" title="Open full page">
        <Icon name="arrows-fullscreen" />
      </a>
      {p.afterLink}
      <button type="button" class="btn btn-sm btn-outline-secondary" aria-label="Close" title="Close"
        autofocus={p.autofocus} onClick={p.onClose}>
        <Icon name="x-lg" />
      </button>
    </nav>
  );
}

export function DialogHeading(p: {
  children?: JSX.Element;
  customHeading?: JSX.Element;
  closeLabel?: string;
  disabled?: boolean;
  titleId?: string;
  bootstrap?: boolean;
  hideClose?: boolean;
  autofocus?: boolean;
  onClose: () => void;
}) {
  return (
    <header class={p.bootstrap ? "modal-header" : "ui-dialog-heading"}>
      {p.customHeading ?? <h2 id={p.titleId} class={p.bootstrap ? "modal-title" : undefined}>{p.children}</h2>}
      <Show when={!p.hideClose}>
        <button type="button" class="btn-close" disabled={p.disabled} aria-label={p.closeLabel || "Close"} autofocus={p.autofocus}
          onClick={p.onClose} />
      </Show>
    </header>
  );
}

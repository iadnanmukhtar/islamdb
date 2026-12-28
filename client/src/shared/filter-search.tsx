import { createEffect, createSignal, splitProps, type JSX } from "solid-js";
import { Icon } from "./icon";
import "./filter-search.css";

export type FilterOptions = {
  label: string;
  placeholder?: string;
  clearLabel?: string;
  disabled?: boolean;
  value: string;
  onChange: (value: string) => void;
};

export function FilterSearch(p: FilterOptions & {
  class?: string;
  inputClass?: string;
  inputRef?: (input: HTMLInputElement) => void;
  mobile?: boolean;
  icon?: "funnel" | "search";
  onClose?: () => void;
}) {
  let input!: HTMLInputElement;
  return (
    <div class={"ux-rail-search " + (p.class || "")} classList={{ "d-lg-none": p.mobile }} role="search">
      <Icon name={p.icon ?? "funnel"} />
      <input
        ref={el => { input = el; p.inputRef?.(el); }}
        disabled={p.disabled}
        type="search"
        class={p.inputClass}
        dir="auto"
        aria-label={p.label}
        placeholder={p.placeholder || p.label}
        value={p.value}
        onInput={(e) => p.onChange(e.currentTarget.value)}
      />
      <button
        type="button"
        aria-label={p.onClose && !p.value ? "Close filter" : p.clearLabel || "Clear search"}
        disabled={p.disabled || (!p.onClose && !p.value)}
        onClick={() => {
          if (p.onClose) return p.onClose();
          p.onChange("");
          input.focus();
        }}
      >
        <Icon name="x-lg" />
      </button>
    </div>
  );
}

/** Keep the original row mounted so closing restores its selection and dimensions. */
export function InlineFilter(p: FilterOptions & { children: JSX.Element; mobile?: boolean }) {
  const [, options] = splitProps(p, ["children", "mobile"]);
  const [editing, setEditing] = createSignal(false);
  const expanded = () => editing() || !!p.value;
  let trigger!: HTMLButtonElement;
  let input!: HTMLInputElement;
  // URL-backed filters can clear after the event has finished. Wait for the
  // trigger to be visible again before returning keyboard focus.
  let returnFocus = false;
  createEffect(() => {
    if (expanded() || !returnFocus) return;
    returnFocus = false;
    trigger.focus({ preventScroll: true });
  });
  function close() {
    returnFocus = true;
    if (p.value) p.onChange("");
    setEditing(false);
  }
  return (
    <div class="ux-inline-filter" classList={{ "mobile-only": p.mobile, "is-filtering": expanded() }}>
      <div class="ux-filter-labels">{p.children}</div>
      <button ref={trigger} type="button" class="ux-filter-trigger" aria-label={p.label}
        aria-expanded={expanded()} disabled={p.disabled}
        onClick={() => {
          setEditing(true);
          input.focus({ preventScroll: true });
        }}>
        <Icon name="funnel" />
      </button>
      <div class="ux-filter-overlay ux-system" inert={!expanded()}
        onFocusIn={() => setEditing(true)}
        onFocusOut={event => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setEditing(false);
        }}
        on:keydown={event => {
          if (event.key !== "Escape" || event.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}>
        <FilterSearch {...options} inputRef={el => input = el} onClose={close} />
      </div>
    </div>
  );
}

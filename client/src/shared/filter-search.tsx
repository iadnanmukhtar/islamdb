import { Icon } from "./icon";

export function FilterSearch(p: {
  class?: string;
  inputClass?: string;
  inputRef?: (input: HTMLInputElement) => void;
  icon?: "funnel" | "search";
  clearLabel?: string;
  disabled?: boolean;
  mobile?: boolean;
  placeholder?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  let input!: HTMLInputElement;
  return (
    <div
      class={"ux-rail-search " + (p.class || "")}
      classList={{ "d-lg-none": p.mobile }}
      role="search"
    >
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
        aria-label={p.clearLabel || "Clear search"}
        disabled={p.disabled || !p.value}
        onClick={() => {
          p.onChange("");
          input.focus();
        }}
      >
        <Icon name="x-lg" />
      </button>
    </div>
  );
}

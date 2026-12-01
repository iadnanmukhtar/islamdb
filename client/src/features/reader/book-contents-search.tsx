import { Icon } from "../../shell/unlocked-shell";

export function BookContentsSearch(p: { mobile?: boolean; placeholder?: string; label: string; value: string; onChange: (value: string) => void }) {
  let input!: HTMLInputElement;
  return (
    <div
      class={
        "book-contents-search ux-rail-search " + (p.mobile ? "d-lg-none" : "")
      }
      role="search"
    >
      <Icon name="funnel" />
      <input
        ref={input}
        type="search"
        aria-label={p.label}
        placeholder={p.placeholder || "Search chapters"}
        value={p.value}
        onInput={(e) => p.onChange(e.currentTarget.value)}
      />
      <button
        type="button"
        aria-label="Clear search"
        disabled={!p.value}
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

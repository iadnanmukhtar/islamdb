import type { ParentProps } from "solid-js";
import { Icon } from "../../shared/icon";
import "./quran-icon-picker.css";

export function QuranIconPicker(p: ParentProps<{
  icon: string;
  label: string;
  value: string;
  load: () => void;
  onChange: (value: string) => void;
}>) {
  return (
    <label class="quran-icon-picker" title={p.label}>
      <Icon name={p.icon} />
      <select aria-label={p.label} value={p.value}
        onFocus={p.load} onPointerEnter={p.load} onPointerDown={p.load}
        onChange={event => p.onChange(event.currentTarget.value)}>
        {p.children}
      </select>
    </label>
  );
}

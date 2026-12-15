import { createSignal, onMount } from "solid-js";
import { browserStorage } from "../../shared/browser-storage";

type SizeOptions = {
  label: string;
  key: string;
  min: number;
  max: number;
  step: number;
  default: number;
  // Passage readers historically stored a scale such as 1.05 instead of 105.
  storedAsScale?: boolean;
};

export function createTextSize(options: SizeOptions) {
  const {key, min, max, step} = options;
  const [value, setValue] = createSignal(options.default);
  const units = options.storedAsScale ? 100 : 1;
  onMount(() => {
    const saved = Math.round(Number(browserStorage("localStorage")?.getItem(key)) * units);
    if (saved >= min && saved <= max && (saved - min) % step === 0) setValue(saved);
  });
  function change(next: number) {
    setValue(next);
    try {
      const store = browserStorage("localStorage");
      if (next === options.default) store?.removeItem(key);
      else store?.setItem(key, String(next / units));
    } catch { /* When storage is full, keep the choice for this visit. */ }
  }
  return { ...options, value, scale: () => value() / options.default, change };
}

export type TextSize = ReturnType<typeof createTextSize>;

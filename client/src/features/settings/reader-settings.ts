import { browserStorage } from "../../shared/browser-storage";
import { createSignal } from "solid-js";
export const [script, setScript] = createSignal("body");
export const scripts = [
  ["body", "Uthmani"],
  ["body_indopak", "Indo-Pak"],
  ["body_warsh", "Warsh"],
];
export function chooseScript(value: string) {
  if (scripts.some(([id]) => id === value)) {
    setScript(value);
    browserStorage("localStorage")?.setItem("unlocked-script", value);
  }
}

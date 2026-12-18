import { type JSX } from "solid-js";

export function CountPill(p: { children: JSX.Element; variant?: "default" | "soft"; class?: string; label?: string }) {
  const tone = () => p.variant === "soft" ? "count-pill-soft" : "text-bg-secondary";
  return <span class={`badge ${tone()}${p.class ? " " + p.class : ""}`} aria-label={p.label}>{p.children}</span>;
}

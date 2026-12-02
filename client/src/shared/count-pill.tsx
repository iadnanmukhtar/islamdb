import { type JSX } from "solid-js";

export function CountPill(p: { children: JSX.Element; class?: string; label?: string }) {
  return <span class={"badge text-bg-secondary" + (p.class ? " " + p.class : "")} aria-label={p.label}>{p.children}</span>;
}

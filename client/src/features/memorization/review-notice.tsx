import type { JSX } from "solid-js";

export function ReviewNotice(p: { children: JSX.Element }) {
  return <div class="mudhakkir-review-notice" role="status" dir="ltr" lang="en">
    <span class="spinner-border spinner-border-sm" aria-hidden="true" />
    {p.children}
  </div>;
}

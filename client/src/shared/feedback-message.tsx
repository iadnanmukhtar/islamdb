import { Show } from "solid-js";

export function FeedbackMessage(p: {
  message?: string;
  error?: boolean;
  retry?: () => void;
  retryLabel?: string;
}) {
  return <Show when={p.message}>
    <p role={p.error ? "alert" : "status"}>
      {p.message}<Show when={p.retry}>
        <> <button type="button" class="ux-text-action" onClick={() => p.retry?.()}>{p.retryLabel || "Retry"}</button></>
      </Show>
    </p>
  </Show>;
}

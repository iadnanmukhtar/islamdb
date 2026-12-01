import { createSignal, Show } from "solid-js";
import guide from "./memorization-guide.html?raw";
import "./mudhakkir.css";

export function MemorizationGuide() {
  return <div innerHTML={guide} />;
}
export function GuideDialog() {
  let dialog!: HTMLDialogElement;
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <button
        class="btn btn-sm btn-outline-secondary"
        onClick={() => {
          setOpen(true);
          dialog.showModal();
        }}
      >
        How it works
      </button>
      <dialog
        ref={dialog}
        class="ui-dialog mudhakkir-guide-dialog"
        aria-label="How Quran memorization works"
        onClose={() => setOpen(false)}
      >
        <Show when={open()}>
          <MemorizationGuide />
        </Show>
        <footer>
          <a href="/quran/settings#memorization">Memorization settings</a>{" "}
          <button class="btn btn-sm btn-primary" onClick={() => dialog.close()}>
            Got it
          </button>
        </footer>
      </dialog>
    </>
  );
}

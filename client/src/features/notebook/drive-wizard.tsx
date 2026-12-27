import { createSignal, For, onCleanup, onMount } from "solid-js";
import { mountDrive, type DriveSetup } from "../settings/settings-drive-controls";
import { IconButton } from "../../shared/icon-button";
import "./drive-wizard.css";

// One controller serves both the landing page and its open editor. A reader
// without a landing page mounts the same controller on the inline Drive panel.
export function createDriveWizard(automatic: () => boolean) {
  const [setup, setSetup] = createSignal<DriveSetup>();
  const [choice, setChoice] = createSignal<"auto" | "open" | "dismissed">("auto");
  const open = () => setChoice("open");
  function mount(root: HTMLElement, ready?: (value: boolean) => void) {
    const reset = () => {
      setSetup(undefined);
      setChoice("auto");
      ready?.(false);
    };
    let dispose: (() => void) | undefined;
    const refresh = () => {
      dispose?.();
      reset();
      root.hidden = !navigator.onLine;
      dispose = navigator.onLine ? mountDrive(root, (connected, value) => {
        ready?.(connected);
        if (!value) setChoice("auto");
        setSetup(value);
      }, open) : undefined;
    };
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      dispose?.();
      reset();
    };
  }
  return {
    setup, mount, open,
    visible: () => !!setup() && (choice() === "open" || (choice() === "auto" && automatic())),
    dismiss: () => setChoice("dismissed"),
  };
}

export type DriveWizardController = ReturnType<typeof createDriveWizard>;

export function DriveWizard(p: {setup: DriveSetup; close: () => void}) {
  let dialog!: HTMLDialogElement;
  const steps = ["Choose your Google account", "Allow access to Notebook files", "Copy and verify your notes"];
  const step = () => p.setup.migrating ? 3 : p.setup.working ? 2 : 1;
  onMount(() => {
    dialog.showModal();
    onCleanup(() => dialog.close());
  });
  return <dialog ref={dialog} class="notebook-drive-wizard ux-system"
    aria-labelledby="drive-setup-title" aria-describedby="drive-setup-info"
    onCancel={e => { e.preventDefault(); e.stopPropagation(); p.close(); }}>
    <IconButton class="drive-setup-close" icon="x-lg" label="Close Drive setup" onClick={p.close} />
    <img src="/static/img/notebook-drive.svg" width="44" alt="" />
    <h2 id="drive-setup-title">{p.setup.label}</h2>
    <p id="drive-setup-info">Keep your notes in sync across devices. Notebook will copy your account notes to a Hadith Unlocked folder in your Drive.</p>
    <ol>
      <For each={steps}>{(label, i) =>
        <li aria-current={step() === i()+1 ? "step" : undefined}>
          <span aria-hidden="true">{step() > i()+1 ? "✓" : i()+1}</span>{label}
        </li>
      }</For>
    </ol>
    <p role="status">{p.setup.message || (p.setup.working ? "Complete authorization in the Google window." : "")}</p>
    <footer>
      <button type="button" class="later" onClick={p.close}>{p.setup.working ? "Hide" : "Not now"}</button>
      <button type="button" class="ux-primary-action" disabled={p.setup.working} onClick={() => p.setup.connect()}>
        {p.setup.working ? p.setup.migrating ? "Moving notes…" : "Connecting…" : p.setup.label}
      </button>
    </footer>
  </dialog>;
}

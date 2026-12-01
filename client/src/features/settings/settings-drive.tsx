import { onMount, onCleanup } from "solid-js";
import { Icon } from "../../shell/unlocked-shell";
import { mountDrive } from "./settings-drive-controls";
export function SettingsDrive(p: { signed: boolean }) {
  let panel!: HTMLDivElement;
  onMount(() => {
    if (p.signed) onCleanup(mountDrive(panel));
  });
  return (
    <div ref={panel}>
      <div class="ux-panel-header">
        <p class="text-muted small mb-0">
          Manage Google Drive storage for your notebook and optional copies of
          posts and articles.{" "}
          <span hidden={p.signed}>Sign in to manage your connection.</span>
        </p>
      </div>
      <div
        class="small"
        data-notebook-drive-panel
        data-notebook-drive-settings
        hidden
      >
        <div class="settings-drive-status">
          <Icon name="journal-text" />
          <span data-notebook-drive-message role="status"></span>
        </div>
        <div class="settings-drive-actions">
          <button
            type="button"
            class="ux-primary-action"
            data-notebook-drive-connect
            hidden
          >
            Connect Google Drive
          </button>
          <button
            type="button"
            class="ux-secondary-action"
            data-notebook-drive-import
            hidden
          >
            Import from Google Drive
          </button>
          <a
            data-notebook-drive-folder
            target="_blank"
            rel="noopener"
            class="ux-text-action"
            hidden
          >
            Open folder
          </a>
          <button
            type="button"
            class="ux-text-action"
            data-notebook-drive-disconnect
            hidden
          >
            Disconnect
          </button>
        </div>
        <div class="mt-2" data-community-drive-controls hidden>
          <div class="form-check form-switch">
            <input
              id="settings-drive-copies"
              type="checkbox"
              class="form-check-input"
              role="switch"
              data-community-drive-enabled
            />
            <label for="settings-drive-copies" class="form-check-label">
              Keep copies of my posts and articles in Google Drive
            </label>
          </div>
          <p class="text-muted small mb-1">
            Copies are saved as Markdown in the “Hadith Unlocked Posts and
            Articles” folder in Google Drive. New posts and articles sync
            automatically; existing content is copied only when you update it.
            Deleting content moves its copy to Drive trash. Changes made in
            Drive do not sync back.
          </p>
          <p class="text-muted small mb-1">
            Turning this off or disconnecting pauses syncing and leaves your
            copies in Drive.
          </p>
          <span
            class="small text-muted"
            data-community-drive-status
            role="status"
          ></span>
        </div>
      </div>
    </div>
  );
}

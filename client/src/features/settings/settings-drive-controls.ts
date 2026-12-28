import { retryableSyncError } from "../notebook/notebook-sync";
import { notebookJson } from "../notebook/notebook-request";
import { auth } from "../../shared/data";
import { loadGoogleServices } from "../account/google-sign-in";
interface DriveState {
  configured: boolean;
  connected: boolean;
  migrated: boolean;
  needsDriveAccess: boolean;
  folderUrl?: string;
  folderId: string;
  clientId: string;
  googleAccount?: string;
  picker?: { apiKey: string; appId: string };
}
interface ShadowState { enabled: boolean; pending: number }

export interface DriveSetup {
  label: string;
  working: boolean;
  migrating: boolean;
  message: string;
  connect: () => void;
}

// Scope Drive and Picker callbacks to the mounted Settings panel.
export function mountDrive(root: HTMLElement, onReady?: (ready: boolean, setup?: DriveSetup) => void,
  requestSetup?: () => void) {
  void loadGoogleServices().catch(() => {});
  let state: DriveState | null = null,
    working = false,
    generation = 0,
    message = "";
  let pickerLoading: Promise<void> | null = null,
    shadow: ShadowState | null = null;
  const importButtons = [
    ...root.querySelectorAll<HTMLButtonElement>("[data-notebook-drive-import]"),
  ];
  const panels = [...root.querySelectorAll<HTMLElement>("[data-notebook-drive-panel]")];
  async function request(path = "", method = "GET", body?: unknown) {
    const token = auth()?.token;
    if (!token) throw new Error("Please sign in to connect Google Drive.");
    return notebookJson("/notebook/drive" + path, method, body);
  }
  function paint() {
    const ready = !!state?.connected && state.migrated && !state.needsDriveAccess;
    const label = state?.needsDriveAccess ? "Reconnect Google Drive"
      : state?.connected ? "Finish moving notes" : "Connect Google Drive";
    onReady?.(ready && !message, !ready && state?.configured ? {
      label, working, message, connect, migrating: state.connected && !state.needsDriveAccess,
    } : undefined);
    for (const button of importButtons) {
      button.hidden = !state?.connected || !state?.migrated;
      button.disabled = working || !!state?.needsDriveAccess;
    }
    for (const panel of panels) {
      const controls = panel.querySelector<HTMLElement>("[data-community-drive-controls]");
      if (controls) {
        controls.hidden = !state?.connected || !shadow;
        const toggle = controls.querySelector<HTMLInputElement>("[data-community-drive-enabled]");
        toggle!.checked = !!shadow?.enabled;
        toggle!.disabled = working;
        controls.querySelector("[data-community-drive-status]")!.textContent =
          !shadow?.enabled
            ? "Copying is off."
            : shadow.pending
              ? `${shadow.pending} copy update(s) pending. Sync retries automatically while connected.`
              : "Copying is on. New saves will sync automatically.";
      }
      const settingsPanel = panel.hasAttribute("data-notebook-drive-settings");
      panel.hidden =
        (!state && !message) ||
        !!(!settingsPanel &&
          state?.connected &&
          state.migrated &&
          !state.needsDriveAccess &&
          !message);
      if (!state) {
        panel.querySelector("[data-notebook-drive-message]")!.textContent =
          message;
        continue;
      }
      panel.dataset.connected = String(!!state.connected);

      panel.querySelector("[data-notebook-drive-message]")!.textContent =
        message ||
        (state.needsDriveAccess
          ? "Reconnect to use limited access to files you create or select for your notebook."
          : !state.configured
            ? "Google Drive storage is being set up. Your existing notes are preserved."
            : !state.connected
              ? "Connect Google Drive to store your notes in a Hadith Unlocked folder. Existing notes will be copied there."
              : !state.migrated
                ? "Finish moving your existing notes to Google Drive."
                : panel.hasAttribute("data-notebook-drive-compact")
                  ? ""
                  : "Your notes are stored in Google Drive.");
      const button = panel.querySelector<HTMLButtonElement>("[data-notebook-drive-connect]")!;
      button.hidden =
        !state.configured ||
        (state.connected && state.migrated && !state.needsDriveAccess);
      button.disabled = working;
      button.textContent = label;
      const folder = panel.querySelector<HTMLAnchorElement>("[data-notebook-drive-folder]");
      if (folder) {
        folder.hidden = !settingsPanel || !state.connected || !state.folderUrl;
        if (state.folderUrl) folder.href = state.folderUrl;
      }
      const disconnect = panel.querySelector<HTMLButtonElement>(
        "[data-notebook-drive-disconnect]",
      );
      if (disconnect) {
        disconnect.hidden = !settingsPanel || !state.connected;
        disconnect.disabled = working;
      }
    }
  }
  let retry: ReturnType<typeof setTimeout> | undefined;
  async function refresh(attempt = 0) {
    clearTimeout(retry);
    const ownGeneration = generation;
    const owner = auth()?.uid;
    try {
      if (!auth()?.token) {
        state = null;
        paint();
        return;
      }
      const result = await request();
      if (ownGeneration !== generation || auth()?.uid !== owner) return;
      state = result;
      if (attempt) message = "";
      if (root.querySelector<HTMLElement>("[data-community-drive-controls]"))
        shadow = await request("/shadow");
      if (ownGeneration !== generation) return;
      paint();
    } catch (err) {
      if (ownGeneration === generation && auth()?.uid === owner) {
        // An upstream timeout is not a disconnection. Retry the read only,
        // never replaying an authorization, migration or import.
        if (!working && navigator.onLine && attempt < 2 && retryableSyncError(err)) {
          retry = setTimeout(() => {
            if (ownGeneration === generation && !working && auth()?.uid === owner && navigator.onLine)
              void refresh(attempt + 1);
          }, 2000 * (attempt + 1));
          return;
        }
        message = err instanceof Error ? err.message : String(err);
        paint();
      }
    }
  }
  async function migrate(ownGeneration: number) {
    let done = false;
    while (!done && ownGeneration === generation) {
      message = "Copying and verifying existing notes in Google Drive…";
      paint();
      done = (await request("/migrate", "POST")).done;
    }
    if (ownGeneration !== generation) return;
    message = "";
    await refresh();
    if (ownGeneration === generation && state?.connected && state.migrated && !state.needsDriveAccess)
      document.dispatchEvent(new CustomEvent("notebookDriveConnected"));
  }
  async function finishMigration() {
    working = true;
    paint();
    const ownGeneration = generation;
    try {
      await migrate(ownGeneration);
    } catch (err) {
      if (ownGeneration === generation) message = err instanceof Error ? err.message : String(err);
    } finally {
      if (ownGeneration === generation) {
        working = false;
        paint();
      }
    }
  }
  function connect() {
    if (working || !state?.configured) return;
    if (state.connected && !state.needsDriveAccess) {
      finishMigration();
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      message = "Google authorization is still loading. Please try again.";
      paint();
      return;
    }
    const ownGeneration = generation;
    working = true;
    message = "";
    paint();
    const client = window.google.accounts.oauth2.initCodeClient({
      client_id: state.clientId,
      scope: "openid email https://www.googleapis.com/auth/drive.file",
      include_granted_scopes: false,
      ux_mode: "popup",
      callback: async (response) => {
        if (ownGeneration !== generation) return;
        try {
          if (!response.code || response.error)
            throw new Error("Google Drive authorization was not completed.");
          const result = await request("/connect", "POST", {
            code: response.code,
          });
          if (ownGeneration !== generation) return;
          state = result;
          await migrate(ownGeneration);
        } catch (err) {
          if (ownGeneration === generation) message = err instanceof Error ? err.message : String(err);
        } finally {
          if (ownGeneration === generation) {
            working = false;
            paint();
          }
        }
      },
      error_callback: () => {
        if (ownGeneration === generation) {
          working = false;
          message =
            "Google Drive authorization was cancelled or blocked. Please try again.";
          paint();
        }
      },
    });
    try { client.requestCode(); }
    catch {
      working = false;
      message = "Allow the Google Drive pop-up and try again.";
      paint();
    }
  }
  function loadPicker() {
    if (window.google?.picker) return Promise.resolve();
    if (pickerLoading) return pickerLoading;
    pickerLoading = new Promise<void>((resolve, reject) => {
      const load = () =>
        window.gapi.load("picker", {
          callback: resolve,
          onerror: () =>
            reject(
              new Error(
                "Google Drive file selection could not load. Please retry.",
              ),
            ),
          timeout: 15000,
          ontimeout: () =>
            reject(
              new Error("Google Drive file selection timed out. Please retry."),
            ),
        });
      if (typeof window.gapi?.load === "function") {
        load();
        return;
      }
      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.onload = load;
      script.onerror = () =>
        reject(
          new Error(
            "Google Drive file selection could not load. Please retry.",
          ),
        );
      document.head.appendChild(script);
    }).catch((err) => {
      pickerLoading = null;
      throw err;
    });
    return pickerLoading;
  }
  function importFromDrive() {
    if (working || !state?.connected || state.needsDriveAccess) return;
    if (!state.picker) {
      message =
        "Import from Google Drive is being set up. Please try again later.";
      paint();
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      message = "Google authorization is still loading. Please try again.";
      paint();
      return;
    }
    const ownGeneration = generation;
    working = true;
    message = "";
    paint();
    const finish = () => {
      if (ownGeneration === generation) {
        working = false;
        paint();
      }
    };
    const {folderId, picker: pickerSettings} = state;
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: state.clientId,
      scope: "https://www.googleapis.com/auth/drive.file",
      include_granted_scopes: false,
      ...(state.googleAccount ? { hint: state.googleAccount } : {}),
      error_callback: () => {
        if (ownGeneration === generation)
          message = "Google Drive file selection was cancelled or blocked.";
        finish();
      },
      callback: async (response) => {
        if (ownGeneration !== generation) return;
        try {
          if (response.error || !response.access_token)
            throw new Error("Google Drive authorization was not completed.");
          await loadPicker();
          if (ownGeneration !== generation) return;
          const pickerApi = window.google.picker;
          const view = new pickerApi.DocsView(pickerApi.ViewId.DOCS);
          view.setIncludeFolders(true)
            .setSelectFolderEnabled(false)
            .setParent(folderId);
          const picker: google.picker.Picker = new pickerApi.PickerBuilder()
            .addView(view)
            .setTitle("Choose Markdown files from your Hadith Unlocked folder")
            .setOAuthToken(response.access_token)
            .setDeveloperKey(pickerSettings.apiKey)
            .setAppId(pickerSettings.appId)
            .setOrigin(window.location.origin)
            .enableFeature(pickerApi.Feature.MULTISELECT_ENABLED)
            .setCallback(async (data) => {
              if (ownGeneration !== generation) {
                picker.dispose();
                return;
              }
              if (data.action === pickerApi.Action.CANCEL) {
                picker.dispose();
                finish();
                return;
              }
              if (data.action !== pickerApi.Action.PICKED) return;
              picker.dispose();
              try {
                const docs = data.docs || [];
                if (
                  !docs.length ||
                  docs.length > 20 ||
                  docs.some((doc) => !/\.md$/i.test(doc.name || ""))
                )
                  throw new Error(
                    "Choose between 1 and 20 Markdown (.md) files.",
                  );
                message = "Importing selected notes…";
                paint();
                const result = await request("/import", "POST", {
                  fileIds: docs.map((doc) => doc.id),
                });
                if (ownGeneration !== generation) return;
                message = `${result.notes.length} note${result.notes.length === 1 ? "" : "s"} ready. Existing files were updated without making copies.`;
                document.dispatchEvent(
                  new CustomEvent("notebookDriveConnected"),
                );
              } catch (err) {
                if (ownGeneration === generation) message = err instanceof Error ? err.message : String(err);
              } finally {
                finish();
              }
            })
            .build();
          picker.setVisible(true);
        } catch (err) {
          if (ownGeneration === generation) message = err instanceof Error ? err.message : String(err);
          finish();
        }
      },
    });
    tokenClient.requestAccessToken();
  }
  root
    .querySelector<HTMLInputElement>("[data-community-drive-enabled]")
    ?.addEventListener("change", async (event) => {
      const enabled = (event.currentTarget as HTMLInputElement).checked,
        ownGeneration = generation;
      working = true;
      paint();
      try {
        const result = await request("/shadow", "PUT", { enabled });
        if (ownGeneration === generation) {
          shadow = result;
          message = "";
        }
      } catch (err) {
        if (ownGeneration === generation) message = err instanceof Error ? err.message : String(err);
      } finally {
        if (ownGeneration === generation) {
          working = false;
          paint();
        }
      }
    });
  for (const button of importButtons)
    button.addEventListener("click", importFromDrive);
  const begin = requestSetup || connect;
  for (const panel of panels) {
    panel
      .querySelector<HTMLButtonElement>("[data-notebook-drive-connect]")!
      .addEventListener("click", begin);
    panel
      .querySelector("[data-notebook-drive-disconnect]")
      ?.addEventListener("click", async () => {
        if (working) return;
        // Keep unsaved drafts in place; the existing editor will prompt before leaving.
        working = true;
        paint();
        const ownGeneration = generation;
        try {
          await request("", "DELETE");
          if (ownGeneration !== generation) return;
          message = "";
          await refresh();
          document.dispatchEvent(new CustomEvent("notebookDriveDisconnected"));
        } catch (err) {
          if (ownGeneration === generation) message = err instanceof Error ? err.message : String(err);
        } finally {
          if (ownGeneration === generation) {
            working = false;
            paint();
          }
        }
      });
  }
  const recheck = () => {
    if (working) return;
    generation++;
    message = "";
    void refresh();
  };
  if (onReady) {
    window.addEventListener("focus", recheck);
    window.addEventListener("online", recheck);
    document.addEventListener("notebookDriveDisconnected", recheck);
    document.addEventListener("notebookDriveConnected", recheck);
  }
  refresh();
  return () => {
    for (const panel of panels)
      panel.querySelector("[data-notebook-drive-connect]")?.removeEventListener("click", begin);
    for (const button of importButtons) button.removeEventListener("click", importFromDrive);
    clearTimeout(retry);
    window.removeEventListener("focus", recheck);
    window.removeEventListener("online", recheck);
    document.removeEventListener("notebookDriveDisconnected", recheck);
    document.removeEventListener("notebookDriveConnected", recheck);
    generation++;
  };
}

import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { notebookThemes } from "../../../../shared/notebook-theme";
import { FormSwitch } from "../../shared/form-switch";
import { IconButton } from "../../shared/icon-button";
import { Icon } from "../../shared/icon";
import { HelpLink } from "../../shared/help-link";
import { auth } from "../../shared/data";
import { GoogleHeader } from "../account/google-header";
import { signedInUser } from "../account/google-sign-in";
import { sessionKey } from "../../shared/browser-storage";
import { cacheNotebook, cachedNotebook, notebookCacheKey, readPreferences, savePreferences } from "../settings/preferences";
import { notebookPreferences, type NotebookPreferences } from "./notebook-preferences";
import type { DriveWizardController } from "./drive-wizard";
import "./notebook-settings.css";

export function createNotebookSettings() {
  const [saved, setSaved] = createSignal(notebookPreferences());
  const [draft, setDraft] = createSignal<Partial<NotebookPreferences>>();
  const [zoom, setZoom] = createSignal<number>();
  const active = createMemo(() => ({...saved(), ...draft()}));
  const size = () => draft()?.textSize ?? zoom() ?? saved().textSize;
  let generation = 0;
  let account = auth()?.uid;
  function checkAccount() {
    const uid = auth()?.uid;
    if (uid === account) return;
    account = uid;
    setDraft(undefined);
    setZoom(undefined);
    void refresh();
  }
  createEffect(on(signedInUser, checkAccount));
  async function refresh() {
    const request = ++generation, uid = auth()?.uid;
    setSaved(notebookPreferences(cachedNotebook(uid)));
    if (!uid || !navigator.onLine) return;
    try {
      const settings = await readPreferences();
      if (request === generation && uid === auth()?.uid) {
        cacheNotebook(uid, settings.notebook);
        setSaved(notebookPreferences(settings.notebook));
      }
    } catch { /* Keep the last locally saved preferences. */ }
  }
  onMount(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === sessionKey || event.key === null) checkAccount();
      if (event.key === notebookCacheKey(account) || event.key === null) {
        generation++;
        setSaved(notebookPreferences(cachedNotebook(account)));
      }
    };
    window.addEventListener("storage", changed);
    onCleanup(() => { generation++; window.removeEventListener("storage", changed); });
  });
  async function save(fields: Partial<NotebookPreferences>) {
    const uid = auth()?.uid;
    if (account !== uid) {
      checkAccount();
      throw Error("Your account changed. Reopen Notebook settings.");
    }
    if (uid && !navigator.onLine) throw Error("Reconnect to save your account settings.");
    const result = await savePreferences("notebook", fields);
    if (uid !== auth()?.uid) throw Error("Your account changed. Reopen Notebook settings.");
    generation++;
    setSaved(notebookPreferences(result.notebook));
    if (fields.textSize !== undefined) setZoom(undefined);
  }
  return {
    active, draft, setDraft, size, setZoom, refresh,
    open: () => setDraft(zoom() === undefined ? {} : {textSize:size()}),
    close: () => setDraft(undefined),
    saveTheme: (theme: string) => save({theme}),
    async commit() {
      const values = draft();
      if (!values) return;
      if (Object.keys(values).length) await save(values);
      setDraft(undefined);
    },
  };
}

export type NotebookSettings = ReturnType<typeof createNotebookSettings>;

export function NotebookSettingsButton(p: {settings: NotebookSettings}) {
  return <IconButton label="Notebook settings" aria-haspopup="dialog" icon="gear" onClick={p.settings.open} />;
}

export function NotebookAccount(p: {settings?: NotebookSettings}) {
  return <div class="notebook-account">
    <Show when={p.settings}>{settings => <NotebookSettingsButton settings={settings()} />}</Show>
    <GoogleHeader notebook />
  </div>;
}

export function NoteTextSize(p: {value: number; change: (size: number) => void}) {
  return <label class="notebook-zoom">
    Text size{" "}
    <input type="range" aria-label="Text size" min="75" max="200" step="5" value={p.value}
      onInput={e => p.change(e.currentTarget.valueAsNumber)} />{" "}
    <span>{p.value}%</span>
  </label>;
}

export function NoteColors(p: {selected: string; select: (theme: string) => void; samples?: boolean}) {
  return <For each={notebookThemes}>{name =>
    <button type="button" data-note-theme={name} aria-pressed={p.selected === name} onClick={() => p.select(name)}>
      <Show when={p.samples}><b aria-hidden="true">Aa</b></Show>{name}
    </button>
  }</For>;
}

export function NotebookSettingsPanel(p: {
  settings: NotebookSettings;
  wizard: DriveWizardController;
  connected: boolean;
  signed: boolean;
  openFiles: () => void;
}) {
  let dialog!: HTMLDialogElement;
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const prefs = p.settings;
  const update = (fields: Partial<NotebookPreferences>) => prefs.setDraft({...prefs.draft(), ...fields});
  const close = () => { if (!busy()) prefs.close(); };
  onMount(() => {
    dialog.showModal();
    onCleanup(() => dialog.close());
  });
  async function save() {
    if (busy()) return;
    setBusy(true);
    setError("");
    try { await prefs.commit(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const driveLabel = () => p.connected ? "Connected" : p.wizard.setup()?.label.replace(" Google Drive","") ||
    (!p.signed ? "Sign in" : "Manage");
  const DriveLabel = () => <>
    <span><img src="/static/img/notebook-drive.svg" alt="" width="19" />Google Drive</span>
    <span classList={{connected:p.connected}}>{driveLabel()}<Icon name="chevron-right" /></span>
  </>;
  return <dialog class="notebook-settings ux-system" ref={dialog} aria-labelledby="notebook-settings-title"
    onCancel={e => { e.preventDefault(); close(); }}>
    <header>
      <img src="/static/img/notebook.svg" alt="" width="30" />
      <h2 id="notebook-settings-title">Notebook settings</h2>
      <IconButton label="Close Notebook settings" icon="x-lg" class="plain" disabled={busy()} onClick={close} />
    </header>
    <div class="pref-body">
      <fieldset class="pref-group" disabled={busy()}>
        <legend>Appearance</legend>
        <div class="swatches" role="group" aria-label="Note background">
          <NoteColors samples selected={prefs.active().theme} select={theme => update({theme})} />
        </div>
        <NoteTextSize value={prefs.active().textSize} change={textSize => update({textSize})} />
        <FormSwitch leadingLabel="Show line numbers" role="switch" checked={prefs.active().lineNumbers}
          onChange={e => update({lineNumbers:e.currentTarget.checked})} />
      </fieldset>
      <fieldset class="pref-group" disabled={busy()}>
        <legend>Startup</legend>
        <FormSwitch leadingLabel="Reopen last note" role="switch" checked={prefs.active().reopenLast}
          onChange={e => update({reopenLast:e.currentTarget.checked})} />
      </fieldset>
      <section class="pref-group">
        <h3>Files &amp; sync</h3>
        <Show when={p.wizard.setup()} fallback={
          <a class="pref-row" href="/settings#storage" target="_blank" rel="noopener">
            <DriveLabel />
          </a>
        }>
          <button class="pref-row" onClick={p.wizard.open}>
            <DriveLabel />
          </button>
        </Show>
        <button class="pref-row" onClick={p.openFiles}>
          Open .md files<span>Default app setup <Icon name="chevron-right" /></span>
        </button>
        <HelpLink class="pref-row" text guide="notebook" label="Notebook help" />
      </section>
    </div>
    <Show when={error()}><p role="alert">{error()}</p></Show>
    <footer>
      <button class="plain" onClick={() => update(notebookPreferences())} disabled={busy()}>Restore defaults</button>
      <button class="ux-primary-action" onClick={save} disabled={busy()}>{busy() ? "Saving…" : "Save settings"}</button>
    </footer>
  </dialog>;
}

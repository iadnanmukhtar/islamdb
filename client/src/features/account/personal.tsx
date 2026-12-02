import { onSessionReady } from "./google-sign-in";
import { PageMetadata } from "../../shared/page-metadata";
import { FormSwitch } from "../../shared/form-switch";
import { For, Show, createSignal } from "solid-js";
import "./email-preferences.css";

import { useLocation } from "@solidjs/router";
import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";

const emailOptions = [
  ["likes", "Likes"],
  ["reflections", "Reflections and comments"],
  ["replies", "Replies"],
  ["reactions", "Reactions"],
  ["articles", "Notes and articles from authors I follow"],
];
export function EmailPreferences() {
  const loc = useLocation();
  const [prefs, setPrefs] = createSignal<Row>(),
    [authors, setAuthors] = createSignal<Row[]>([]),
    [status, setStatus] = createSignal(""),
    [authorStatus, setAuthorStatus] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  onSessionReady(async () => {
    setStatus("");
    if (!auth()) {
      setStatus(
        "Please sign in using the account button to open your email preferences.",
      );
      return;
    }
    try {
      const [data, me] = await Promise.all([
        json("/community/email-preferences"),
        json("/community/me"),
      ]);
      setPrefs(data.preferences);
      setAuthors(me.subscriptions || []);
    } catch (e) {
      setStatus((e as Error).message);
    }
  });
  async function save(stop = false) {
    setBusy(true);
    setStatus("Saving…");
    try {
      const { preferences } = await json(
        "/community/email-preferences",
        "PUT",
        { preferences: stop ? { ...prefs(), enabled: false } : prefs() },
      );
      setPrefs(preferences);
      setStatus(preferences.enabled ? "Email preferences saved." : "You’re unsubscribed from all email notifications.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function subscribe(author: Row) {
    setBusy(true);
    try {
      const result = await json(
        "/community/authors/" + encodeURIComponent(author.handle) + "/follow",
        "PUT",
        { following: true, email: !author.email },
      );
      setAuthors((rows) =>
        rows.map((r) => (r === author ? { ...r, email: result.email } : r)),
      );
      setAuthorStatus("Author subscription updated.");
    } catch (e) {
      setAuthorStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function toggle(key: string, label: string) {
    return <FormSwitch wrapperClass="email-preference-switch" role="switch" name={key}
      checked={!!prefs()?.[key]} disabled={busy()}
      onChange={e => setPrefs({ ...prefs(), [key]: e.currentTarget.checked })}>{label}</FormSwitch>;
  }
  return (
    <main class="email-preferences ux-system ux-fields">
      <PageMetadata title="Email preferences" description="Manage your email notification preferences." robots="noindex,follow" />
      <header class="ux-page-heading">
        <a class="email-back" href={
          (new URLSearchParams(loc.search).get("from") === "/quran/settings"
            ? "/quran/settings" : "/settings") + "#settings-email-section"
        }><Icon name="arrow-left-short" />Back to My Settings</a>
        <h1 class="ux-page-title">Email preferences</h1>
        <p>Choose which emails you receive and manage your author subscriptions.</p>
      </header>
      <Show when={prefs()} fallback={<p role="status">{status()}</p>}>
        <section aria-labelledby="email-notifications-title">
          <h2 id="email-notifications-title" class="ux-section-title">Email notifications</h2>
          <form class="ux-inset-card" onSubmit={e => { e.preventDefault(); void save(); }}>
            {toggle("enabled", "Receive email notifications")}
            <fieldset disabled={!prefs()?.enabled || busy()}>
              <legend>Email me about</legend>
              <For each={emailOptions}>{([key, label]) => toggle(key, label)}</For>
            </fieldset>
            <div class="email-actions">
              <button class="ux-primary-action" disabled={busy()} type="submit">Save preferences</button>
              <button class="ux-text-action" disabled={busy()} type="button" onClick={() => save(true)}>Unsubscribe from all emails</button>
            </div>
            <p class="email-feedback" role="status">{status()}</p>
          </form>
        </section>
        <section aria-labelledby="email-authors-title">
          <h2 id="email-authors-title" class="ux-section-title">Author subscriptions</h2>
          <p>Choose whose notes and articles arrive by email. Enable notes and articles notifications above to receive them.</p>
          <div class="ux-inset-card">
            <For each={authors()} fallback={<p class="small text-muted mb-0">Follow an author to subscribe to their notes and articles.</p>}>
              {a => <div class="email-author-row">
                <a href={"/community/@" + encodeURIComponent(a.handle)}>{a.name}</a>
                <button class="ux-secondary-action" disabled={busy()} onClick={() => subscribe(a)}
                  aria-label={(a.email ? "Unsubscribe from " : "Subscribe to ") + a.name}>
                  {a.email ? "Unsubscribe" : "Subscribe"}
                </button>
              </div>}
            </For>
            <p class="email-feedback" role="status">{authorStatus()}</p>
          </div>
        </section>
      </Show>
    </main>
  );
}

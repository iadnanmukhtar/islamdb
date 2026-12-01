import { For, Show, createSignal, onMount } from "solid-js";
import { Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shell/unlocked-shell";

const emailOptions = [
  ["enabled", "Email notifications"],
  ["likes", "Likes"],
  ["reflections", "Reflections"],
  ["replies", "Replies"],
  ["reactions", "Reactions"],
  ["articles", "Articles"],
];
export function EmailPreferences() {
  const loc = useLocation();
  const [prefs, setPrefs] = createSignal<Row>(),
    [authors, setAuthors] = createSignal<Row[]>([]),
    [status, setStatus] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  onMount(async () => {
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
      setAuthors(me.user?.subscriptions || me.subscriptions || []);
    } catch (e) {
      setStatus((e as Error).message);
    }
  });
  async function save(stop = false) {
    setBusy(true);
    try {
      const { preferences } = await json(
        "/community/email-preferences",
        "PUT",
        { preferences: stop ? { ...prefs(), enabled: false } : prefs() },
      );
      setPrefs(preferences);
      setStatus("Email preferences saved.");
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
      setStatus("Author subscription updated.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main class="ui-narrow-page">
      <Title>Email preferences</Title>
      <a
        href={
          (new URLSearchParams(loc.search).get("from") === "/quran/settings"
            ? "/quran/settings"
            : "/settings") + "#settings-email-section"
        }
      >
        <Icon name="arrow-left-short" /> Back to My Settings
      </a>
      <h1>Email preferences</h1>
      <Show when={prefs()}>
        <fieldset disabled={busy()}>
          <For each={emailOptions}>
            {([key, label]) => (
              <label class="ui-list-entry">
                <input
                  type="checkbox"
                  checked={!!prefs()?.[key]}
                  disabled={key !== "enabled" && !prefs()?.enabled}
                  onChange={(e) =>
                    setPrefs({ ...prefs(), [key]: e.currentTarget.checked })
                  }
                />{" "}
                {label}
              </label>
            )}
          </For>
          <div class="ui-toolbar d-flex flex-wrap align-items-center">
            <button onClick={() => save()}>Save preferences</button>
            <button onClick={() => save(true)}>Unsubscribe from all</button>
          </div>
          <h2>Author subscriptions</h2>
          <For
            each={authors()}
            fallback={
              <p>Follow an author to subscribe to their notes and articles.</p>
            }
          >
            {(a) => (
              <p>
                <a href={"/community/@" + a.handle}>{a.name}</a>{" "}
                <button onClick={() => subscribe(a)}>
                  {a.email ? "Unsubscribe" : "Subscribe"}
                </button>
              </p>
            )}
          </For>
        </fieldset>
      </Show>
      <p role="status">{status()}</p>
    </main>
  );
}

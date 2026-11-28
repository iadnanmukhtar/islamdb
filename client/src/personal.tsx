import { For, Show, createSignal, onMount } from "solid-js";
import { Title } from "@solidjs/meta";
import { useLocation } from "@solidjs/router";
import { auth, json, type Row } from "./data";
import { Icon } from "./unlocked-shell";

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
    <main class="narrow">
      <Title>Email preferences</Title>
      <a
        href={
          (new URLSearchParams(loc.search).get("from") === "/quran/settings"
            ? "/quran/settings"
            : "/settings") + "#settings-email-section"
        }
      >
        ← Back to My Settings
      </a>
      <h1>Email preferences</h1>
      <Show when={prefs()}>
        <fieldset disabled={busy()}>
          <For each={emailOptions}>
            {([key, label]) => (
              <label class="entry">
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
          <div class="tools d-flex flex-wrap align-items-center">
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
type Bookmark = {
  group: string;
  key: string;
  url?: string;
  label: string;
  section: string;
};
export function Bookmarks() {
  const [items, setItems] = createSignal<Bookmark[]>(),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  async function refresh() {
    setError("");
    if (!auth()) {
      setItems([]);
      return;
    }
    const [{ settings }, content] = await Promise.all([
      json("/user-settings"),
      json("/content-items/bookmarks"),
    ]);
    const marks = settings.bookmarks || {},
      metadata: Row = structuredClone(settings.bookmarkMetadata || {});
    for (const [group, field] of [
      ["hadiths", "hadithIds"],
      ["headings", "headingIds"],
      ["tafsirs", "tafsirRefs"],
    ]) {
      const missing = (marks[group] || []).filter(
        (id: string) => !metadata[group]?.[id]?.url,
      );
      for (let i = 0; i < missing.length; i += 100) {
        const result = await json("/bookmarks/metadata", "POST", {
          [field]: missing.slice(i, i + 100),
        });
        metadata[group] = { ...metadata[group], ...result[group] };
      }
    }
    const list: Bookmark[] = [];
    if (marks.mushafPage)
      list.push({
        group: "mushafPage",
        key: String(marks.mushafPage),
        label: "Page " + marks.mushafPage,
        url: "/quran/page/" + marks.mushafPage,
        section: "Mushaf page",
      });
    for (const [group, section] of [
      ["hadiths", "Hadith"],
      ["headings", "Headings"],
      ["tafsirs", "Tafsir"],
    ]) {
      for (const id of marks[group] || []) {
        const m = metadata[group]?.[id] || {};
        list.push({
          group,
          key: String(id),
          label: m.title || m.ref || String(id),
          url: m.url,
          section: m.type === "quran" ? "Quran" : section,
        });
      }
    }
    for (const item of content.items || [])
      list.push({
        group: "content",
        key: String(item.id),
        url: item.url,
        label: item.title || item.url,
        section: "Content items",
      });
    setItems(list);
  }
  onMount(() => refresh().catch((e) => setError(e.message)));
  async function remove(item?: Bookmark) {
    if (busy()) return;
    setBusy(true);
    try {
      if (!item || item.group !== "content") {
        const { settings } = await json("/user-settings");
        const bookmarks = { ...settings.bookmarks },
          metadata = { ...settings.bookmarkMetadata };
        if (item) {
          if (item.group === "mushafPage") bookmarks.mushafPage = null;
          else {
            bookmarks[item.group] = (bookmarks[item.group] || []).filter(
              (v: unknown) => String(v) !== item.key,
            );
            metadata[item.group] = { ...metadata[item.group] };
            delete metadata[item.group][item.key];
          }
        }
        await json("/user-settings", "PUT", {
          settings: {
            ...settings,
            bookmarks: item ? bookmarks : {},
            bookmarkMetadata: item ? metadata : {},
          },
        });
      }
      if (!item) await json("/content-items/bookmarks", "DELETE");
      else if (item.group === "content")
        await json("/content-items/" + item.key + "/bookmark", "PUT", {
          enabled: false,
        });
      await refresh();
    } catch (e) {
      await refresh().catch(() => {});
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main class="narrow">
      <Title>Bookmarks</Title>
      <h1>Bookmarks</h1>
      <p>
        Your saved reading positions, ayat, tafsir passages, hadith chapters,
        and hadiths.
      </p>
      <Show when={items()?.length}>
        <button disabled={busy()} onClick={() => remove()}>
          Clear all
        </button>
      </Show>
      <For each={[...new Set(items()?.map((item) => item.section))]}>
        {(section) => (
          <section>
            <h2>{section}</h2>
            <For each={items()?.filter((i) => i.section === section)}>
              {(i) => (
                <div class="bookmark-entry">
                  <Show when={i.url} fallback={i.label}>
                    <a href={i.url}>{i.label}</a>
                  </Show>
                  <button
                    disabled={busy()}
                    aria-label={"Remove " + i.label}
                    onClick={() => remove(i)}
                  >
                    <Icon name="bookmark-dash" />
                  </button>
                </div>
              )}
            </For>
          </section>
        )}
      </For>
      <p role="status">
        {error() ||
          (items() === undefined
            ? "Loading…"
            : !items()?.length
              ? "You have not bookmarked any content yet."
              : "")}
      </p>
    </main>
  );
}

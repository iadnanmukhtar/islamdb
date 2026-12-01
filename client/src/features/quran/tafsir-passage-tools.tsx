import { SignInButton } from "../account/sign-in-button";
import { createSignal, onMount, Show } from "solid-js";
import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shell/unlocked-shell";
import { ReminderNote } from "../library/home-reminder-discussion";

export function createTafsirTools(d: Row, title: string) {
  const key = [d.book.slug, d.surah, d.start].join(":");
  const [saved, setSaved] = createSignal(false),
    [busy, setBusy] = createSignal(false);
  onMount(async () => {
    if (auth()) {
      const response = await json("/user-settings").catch(() => null);
      if (response)
        setSaved(!!response.settings?.bookmarks?.tafsirs?.includes(key));
    }
  });
  return function Tools() {
    const [message, setMessage] = createSignal(""),
      [note, setNote] = createSignal(false);
    async function toggle() {
      if (!auth()) return setMessage("Sign in to bookmark this tafsir.");
      if (busy()) return;
      setBusy(true);
      setMessage("");
      try {
        const { settings } = await json("/user-settings");
        const keys = new Set<string>(settings.bookmarks?.tafsirs || []);
        const enabled = !keys.delete(key);
        if (enabled) keys.add(key);
        const metadata = { ...settings.bookmarkMetadata?.tafsirs };
        if (enabled)
          metadata[key] = {
            type: "tafsir",
            ref: "quran:" + d.surah + ":" + d.start,
            title,
            url: d.canonicalHref,
          };
        else delete metadata[key];
        await json("/user-settings", "PUT", {
          settings: {
            ...settings,
            bookmarks: { ...settings.bookmarks, tafsirs: [...keys] },
            bookmarkMetadata: {
              ...settings.bookmarkMetadata,
              tafsirs: metadata,
            },
          },
        });
        setSaved(enabled);
      } catch {
        setMessage("The bookmark could not be saved. Please try again.");
      } finally {
        setBusy(false);
      }
    }
    return (
      <>
        <button
          aria-label="Bookmark this tafsir"
          aria-pressed={saved()}
          disabled={busy()}
          onClick={toggle}
        >
          <Icon name={saved() ? "bookmark-fill" : "bookmark"} />
        </button>
        <button
          aria-label="Add note"
          onClick={() =>
            auth() ? setNote(true) : setMessage("Sign in to add a note.")
          }
        >
          <Icon name="sticky" />
        </button>
        <Show when={message()}>
          <span role="status">
            {message()}{" "}
            <Show when={!auth()}>
              <SignInButton>Sign in</SignInButton>
            </Show>{" "}
            <button aria-label="Dismiss" onClick={() => setMessage("")}>
              <Icon name="x-lg" />
            </button>
          </span>
        </Show>
        <Show when={note()}>
          <ReminderNote
            id={d.verses[0]?.id || d.book.id}
            reference={title}
            source={{ key: "tafsir:" + key, url: d.canonicalHref }}
            close={() => setNote(false)}
          />
        </Show>
      </>
    );
  };
}

import { HadithShare } from "./hadith-share";
import {
  createSignal,
  createResource,
  onMount,
  onCleanup,
  For,
  Show,
} from "solid-js";
import { auth, json, type Row } from "./data";
import { Icon } from "./unlocked-shell";
import { Markdown } from "./text";
export function ReadingActions(p: {
  item: Row;
  book: Row;
  full?: boolean;
  headingUrl?: string;
}) {
  const [signed, setSigned] = createSignal(false),
    [open, setOpen] = createSignal(false),
    [sharing, setSharing] = createSignal(false),
    [text, setText] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [saved, setSaved] = createSignal(false),
    [liked, setLiked] = createSignal(false),
    [count, setCount] = createSignal(0),
    [comments, setComments] = createSignal<Row[]>([]),
    [prompt, setPrompt] = createSignal(false);
  const group = () => (p.headingUrl ? "headings" : "hadiths"),
    kind = () => (p.headingUrl ? "toc" : "hadith");
  const ref = () =>
      p.headingUrl?.replace(/^\//, "") ||
      p.book.alias + ":" + (p.item.displayNumber || p.item.num),
    id = () => Number(p.item.id);
  let root!: HTMLDivElement;
  const [visible, setVisible] = createSignal(false);
  const [list, { refetch }] = createResource(
    () => open() && id(),
    async (value) => {
      const result = await json("/comments/" + value + "?type=" + kind());
      setComments(result);
      return result;
    },
  );
  onMount(() => {
    setSigned(!!auth());
    if (!auth()) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  });
  const [status] = createResource(
    () => signed() && visible() && id(),
    async (value) => {
      const [likes, settings] = await Promise.all([
        json("/likes/" + value + "?type=" + kind()).catch(() => ({
          likes: p.item.likes,
          liked: false,
        })),
        json("/user-settings").catch(() => ({ settings: {} })),
      ]);
      return { value, likes, settings };
    },
  );
  function allowed() {
    if (signed()) return true;
    setPrompt(true);
    return false;
  }
  async function run(f: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      await f();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const [bookmarkChange, setBookmarkChange] = createSignal<number>(),
    [likeChange, setLikeChange] = createSignal<number>();
  const bookmarked = () =>
    bookmarkChange() === id()
      ? saved()
      : (status()?.settings.settings?.bookmarks?.[group()] || []).some(
          (i: number) => Number(i) === id(),
        );
  const isLiked = () =>
    likeChange() === id() ? liked() : status()?.likes.liked || false;
  async function bookmark() {
    if (!allowed()) return;
    await run(async () => {
      const { settings } = await json("/user-settings");
      const previous = settings.bookmarks || {},
        ids = new Set<number>((previous[group()] || []).map(Number)),
        remove = ids.delete(id());
      if (!remove) ids.add(id());
      const metadata = { ...settings.bookmarkMetadata?.[group()] };
      if (remove) delete metadata[id()];
      else
        metadata[id()] = {
          ref: ref(),
          url: "/" + ref(),
          title: p.item.title_en || ref(),
          title_ar: p.item.title || "",
        };
      await json("/user-settings", "PUT", {
        settings: {
          ...settings,
          bookmarks: { ...previous, [group()]: [...ids] },
          bookmarkMetadata: {
            ...settings.bookmarkMetadata,
            [group()]: metadata,
          },
        },
      });
      setSaved(!remove);
      setBookmarkChange(id());
    });
  }
  async function like() {
    if (!allowed()) return;
    await run(async () => {
      const r = await json("/likes/" + id(), "POST", {
        type: kind(),
        action: isLiked() ? "unlike" : "like",
      });
      setLiked(r.liked);
      setCount(r.likes);
      setLikeChange(id());
    });
  }
  function reflect() {
    if (allowed()) setOpen(!open());
  }
  return (
    <div class="hadith-actions" ref={root}>
      <div class="record-actions">
        <button
          title={
            p.headingUrl ? "Bookmark this section" : "Bookmark this hadith"
          }
          aria-label={
            p.headingUrl ? "Bookmark this section" : "Bookmark this hadith"
          }
          aria-pressed={bookmarked()}
          disabled={busy()}
          onClick={bookmark}
        >
          <Icon name={bookmarked() ? "bookmark-fill" : "bookmark"} />
        </button>
        <a
          href={"/notebook?cite=" + encodeURIComponent("/" + ref())}
          title="Add note"
          aria-label="Add note"
        >
          <Icon name="journal-text" />
        </a>
        <button
          title="Like"
          aria-label="Like"
          aria-pressed={isLiked()}
          disabled={busy()}
          onClick={like}
        >
          <Icon name={isLiked() ? "heart-fill" : "heart"} />{" "}
          {likeChange() === id()
            ? count()
            : (status()?.likes.likes ?? p.item.likes ?? 0)}
        </button>
        <button title="Reflections" aria-label="Reflections" onClick={reflect}>
          <Icon name="chat-left-text" />{" "}
          {list()?.length ?? p.item.commented ?? 0}
        </button>
        <Show when={!p.headingUrl}>
          <button
            title="Share"
            aria-label="Share"
            onClick={() => setSharing(!sharing())}
          >
            <Icon name="share" />
          </button>
        </Show>
      </div>
      <Show when={p.full || p.headingUrl}>
        <button
          id={p.full ? "comments" : undefined}
          class="reflect-bar"
          onClick={reflect}
        >
          {p.headingUrl ? "Reflect on this item" : "Reflect on this hadith"}{" "}
          <Icon name="chat-left-text" />
        </button>
      </Show>
      <Show when={prompt()}>
        <p role="status">
          Please <a href="/account">sign in</a> to use this feature.{" "}
          <button aria-label="Dismiss" onClick={() => setPrompt(false)}>
            ×
          </button>
        </p>
      </Show>
      <Show when={sharing()}>
        <HadithShare
          book={p.book}
          item={p.item}
          close={() => setSharing(false)}
        />
      </Show>
      <Show when={open()}>
        <For each={comments()}>
          {(r) => (
            <div>
              <b>{r.user?.name}</b>
              <Markdown text={r.text} />
            </div>
          )}
        </For>
        <textarea
          aria-label="Reflection"
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <button
          disabled={busy() || !text().trim()}
          onClick={() =>
            run(async () => {
              await json("/comments/" + id(), "POST", {
                type: kind(),
                text: text(),
              });
              setText("");
              await refetch();
            })
          }
        >
          Post reflection
        </button>
      </Show>
      <Show when={message()}>
        <p role="status">{message()}</p>
      </Show>
    </div>
  );
}

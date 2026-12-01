import {
  type JSX,
  Show,
  createResource,
  createSignal,
  onMount,
  onCleanup,
} from "solid-js";
import { Icon } from "../../shell/unlocked-shell";
import { auth, json } from "../../shared/data";
import {
  ReaderSignInPrompt,
  ReminderDiscussion,
  ReminderNote,
} from "../library/home-reminder-discussion";
import { plainShareText } from "./record-share";
import { ShareOptions } from "./share-options";

export function ExplanationActions(p: {
  entryId: number;
  headingSharh?: boolean;
  hideDiscussion?: boolean;
  sourceKey?: string;
  print?: () => void;
  text: string;
  introductionActions?: () => JSX.Element;
}) {
  let footer!: HTMLElement;
  const [visible, setVisible] = createSignal(false),
    [signed, setSigned] = createSignal(false);
  const [note, setNote] = createSignal(false),
    [share, setShare] = createSignal(false);
  const [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal(""),
    [prompt, setPrompt] = createSignal(false);
  const [reflections, setReflections] = createSignal(0);
  onMount(() => {
    setSigned(!!auth());
    if (p.sourceKey) { setVisible(true); return; }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(footer);
    onCleanup(() => observer.disconnect());
  });
  const [identity, { refetch }] = createResource(
    () => visible() && p.entryId,
    async (id) => {
      try {
        return {
          item: (
            await json(
              "/content-items/actions?key=" +
                encodeURIComponent(p.sourceKey || ((p.introductionActions ? "intro:" : p.headingSharh ? "heading-sharh:" : "sharh:") + id)),
            )
          ).item,
        };
      } catch {
        return { error: "Item actions could not load." };
      }
    },
  );
  const item = () => identity()?.item;
  const [likes, { mutate: setLikes }] = createResource(
    () => item()?.id,
    (id) =>
      json("/likes/" + id + "?type=content").catch(() => ({
        likes: 0,
        liked: false,
      })),
  );
  const [bookmark, { mutate: setBookmark, refetch: retryBookmark }] =
    createResource(
      () => (!p.introductionActions || !p.sourceKey) && signed() && item()?.id,
      async (id) => {
        try {
          return (await json("/content-items/bookmarks")).items.some(
            (r: { id: number }) => Number(r.id) === Number(id),
          );
        } catch {
          return undefined;
        }
      },
    );
  function allowed() {
    if (signed()) return true;
    setPrompt(true);
    return false;
  }
  async function toggle(kind: "bookmark" | "like") {
    if (!allowed() || busy()) return;
    setBusy(true);
    setStatus("");
    try {
      if (kind === "like")
        setLikes(
          await json("/likes/" + item().id, "POST", {
            type: "content",
            action: likes()?.liked ? "unlike" : "like",
          }),
        );
      else {
        const previous = bookmark() ?? (await retryBookmark());
        if (previous === undefined)
          throw new Error("The bookmark could not load. Please try again.");
        const enabled = !previous;
        await json("/content-items/" + item().id + "/bookmark", "PUT", {
          enabled,
        });
        setBookmark(enabled);
      }
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <footer class="hadith-explanation-actions" ref={footer}>
      <Show when={identity()?.error}>
        <p role="alert">
          {identity()?.error} <button onClick={() => refetch()}>Retry</button>
        </p>
      </Show>
      <Show when={item()}>
        {(r) => (
          <>
            <div
              class="reading-action-bar"
              data-guest={!signed() ? "" : undefined}
            >
              {p.introductionActions?.()}
              <Show when={!p.introductionActions || !p.sourceKey}>
                <button
                  aria-label={p.introductionActions ? "Bookmark this introduction" : "Bookmark this item"}
                  aria-pressed={!!bookmark()}
                  disabled={busy()}
                  onClick={() => toggle("bookmark")}
                >
                  <Icon name={bookmark() ? "bookmark-fill" : "bookmark"} />
                </button>
              </Show>
              <Show when={!p.introductionActions}>
                <button
                  aria-label="Add note"
                  onClick={() => {
                    if (allowed()) setNote(true);
                  }}
                >
                  <Icon name="sticky" />
                </button>
              </Show>
              <button
                aria-label="Like this item"
                aria-pressed={!!likes()?.liked}
                disabled={busy()}
                onClick={() => toggle("like")}
              >
                <Icon name={likes()?.liked ? "heart-fill" : "heart"} />{" "}
                {likes()?.likes || 0}
              </button>
              <Show when={!p.hideDiscussion}>
                <button
                  aria-label="View reflections"
                  onClick={() => {
                    if (allowed()) footer.querySelector("summary")?.click();
                  }}
                >
                  <Icon name="chat-right-text" /> {reflections()}
                </button>
              </Show>
              <button
                aria-label="Share this item"
                onClick={() => setShare(true)}
              >
                <Icon name="share" />
              </button>
            </div>
            <Show when={!p.hideDiscussion}>
              <ReminderDiscussion
                id={r().id}
                count={reflections()}
                onCount={setReflections}
                signed={signed()}
                content
                requireSignIn={() => setPrompt(true)}
              />
            </Show>
            <Show when={prompt()}>
              <ReaderSignInPrompt close={() => setPrompt(false)}/>
            </Show>
            <Show when={status()}>
              <p role="alert">{status()}</p>
            </Show>
            <Show when={note()}>
              <ReminderNote
                id={r().id}
                reference={r().title}
                source={{ key: r().source_key, url: r().url }}
                close={() => setNote(false)}
              />
            </Show>
            <Show when={share()}>
              <ShareOptions print={p.print}
                title={r().title}
                path={r().url}
                text={[r().title,plainShareText(p.text),"hadithunlocked.com"].filter(Boolean).join("\n\n")}
                draft={{path:r().url,title:r().title,arabic:"",english:"",description:plainShareText(p.text)}}
                close={() => setShare(false)}
              />
            </Show>
          </>
        )}
      </Show>
    </footer>
  );
}

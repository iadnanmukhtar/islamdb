import { IconButton } from "../../shared/icon-button";
import {
  createContext,
  createSignal,
  For,
  Show,
  useContext,
  type JSX,
} from "solid-js";
import { createStore } from "solid-js/store";
import { auth, json, type Row } from "../../shared/data";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";

function reactions() {
  const [changes, setChanges] = createStore<Record<string, Row>>({});
  const key = (r: Row) => r.likeSource + "/" + (r.likeId || r.id);
  return {
    read: (r: Row) => ({ ...r, ...changes[key(r)] }),
    update: (r: Row, patch: Row) => setChanges(key(r), patch),
    async mutate(r: Row, action: string, payload: Row) {
      const id = key(r);
      if (changes[id]?.busy) return;
      setChanges(id, { busy: true });
      try {
        const result = await json(
          "/community/" + action + "/" + id,
          "PUT",
          payload,
        );
        if (r.blogCommentSlug) delete result.commentCount;
        setChanges(id, result);
        return result;
      } finally {
        setChanges(id, { busy: false });
      }
    },
  };
}
const Reactions = createContext<ReturnType<typeof reactions>>();
export function WallReactionsProvider(p: { children: JSX.Element }) {
  return (
    <Reactions.Provider value={reactions()}>{p.children}</Reactions.Provider>
  );
}
export function useWallReactions() {
  return useContext(Reactions)!;
}

export function hasShareAction(item: Row) {
  return item.activity !== "comment" && ["article", "note"].includes(item.kind);
}

export function WallEntryActions(p: {
  item: Row;
  expanded: boolean;
  toggle: () => void;
  share: () => void;
  removed?: () => void;
}) {
  const shared = useWallReactions();
  const count = () => shared.read(p.item).commentCount;
  return (
    <div class="reading-action-bar community-entry-actions community-feed-actions">
      <Show when={p.item.likeSource}>
        <WallReactionButtons item={p.item} reply={p.toggle} expanded={p.expanded} removed={p.removed} />
      </Show>
      <Show when={hasShareAction(p.item)}>
        <IconButton icon="share" label="Share" onClick={p.share} />
      </Show>
      <Show when={p.item.likeSource}>
        <button type="button" class="community-comment-toggle" aria-expanded={p.expanded} onClick={p.toggle}>
          {p.expanded ? "Hide comments" : count() ? "View comments (" + count() + ")" : "Add a comment"}
        </button>
      </Show>
    </div>
  );
}

export function WallReactionButtons(p: {
  item: Row;
  reply: () => void;
  expanded?: boolean;
  removed?: () => void;
}) {
  const shared = useWallReactions(),
    state = () => shared.read(p.item);
  const [prompt, setPrompt] = createSignal(false),
    [error, setError] = createSignal("");
  async function change(action: string, body: Row) {
    if (!auth()) return setPrompt(true);
    try {
      const result = await shared.mutate(p.item, action, body);
      if (action === "reposts" && result && !result.reposted) p.removed?.();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <For
        each={[
          ["Like", "heart", "liked", "likeCount", "up"],
          ["Dislike", "hand-thumbs-down", "disliked", "dislikeCount", "down"],
        ]}
      >
        {([label, icon, pressed, count, direction]) => (
          <IconButton icon={icon + (state()[pressed] ? "-fill" : "")} label={label}
            aria-pressed={!!state()[pressed]}
            disabled={state().busy}
            onClick={() =>
              change("votes", {
                direction: state()[pressed] ? null : direction,
              })
            } count={state()[count]} hideZero />
        )}
      </For>
      <IconButton icon="chat-right-text" label="Reply"
        aria-expanded={p.expanded}
        onClick={p.reply} count={state().commentCount} hideZero />
      <IconButton icon="repeat" label="Repost"
        aria-pressed={!!state().reposted}
        disabled={state().busy}
        onClick={() => change("reposts", { reposted: !state().reposted })} count={state().repostCount} hideZero />
      <Show when={prompt()}>
        <ReaderSignInPrompt
          close={() => setPrompt(false)}
          reason="to participate in Community."
        />
      </Show>
      <Show when={error()}>
        <p role="alert">{error()}</p>
      </Show>
    </>
  );
}

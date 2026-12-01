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
import { Icon } from "../../shell/unlocked-shell";
import { ReaderSignInPrompt } from "../library/home-reminder-discussion";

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
          <button
            aria-label={label}
            title={label}
            aria-pressed={!!state()[pressed]}
            disabled={state().busy}
            onClick={() =>
              change("votes", {
                direction: state()[pressed] ? null : direction,
              })
            }
          >
            <Icon name={icon + (state()[pressed] ? "-fill" : "")} />
            {state()[count] || ""}
          </button>
        )}
      </For>
      <button
        aria-label="Reply"
        title="Reply"
        aria-expanded={p.expanded}
        onClick={p.reply}
      >
        <Icon name="chat-right-text" />
        {state().commentCount || ""}
      </button>
      <button
        aria-label="Repost"
        title="Repost"
        aria-pressed={!!state().reposted}
        disabled={state().busy}
        onClick={() => change("reposts", { reposted: !state().reposted })}
      >
        <Icon name="repeat" />
        {state().repostCount || ""}
      </button>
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

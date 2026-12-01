import { createSignal, onMount, Show, type JSX } from "solid-js";
import { Icon } from "../../shell/unlocked-shell";
import { auth, json, type Row } from "../../shared/data";
import { dismissShareBackdrop } from "../hadith/share-composer";
import { ReaderSignInPrompt } from "../library/home-reminder-discussion";

export function mediaUrl(value?: string) {
  return value?.replace(
    /^\/community\/(media|profile-photo)\//,
    "/api/v1/community/$1/",
  );
}

export function Avatar(p: { author?: Row }) {
  const [failed, setFailed] = createSignal(false);
  return (
    <span class="community-avatar" aria-hidden="true">
      <Show
        when={
          !failed() && mediaUrl(p.author?.photo || p.author?.avatarFallback)
        }
        fallback={<Icon name="person" />}
      >
        {(src) => (
          <img
            alt=""
            src={src()}
            loading="lazy"
            referrerpolicy="no-referrer"
            onError={() => setFailed(true)}
          />
        )}
      </Show>
    </span>
  );
}

export function WallDialog(p: {
  title: string;
  heading?: JSX.Element;
  close: () => void;
  busy?: boolean;
  allowClose?: () => boolean;
  children: JSX.Element;
}) {
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  return (
    <dialog
      ref={dialog}
      class="ui-dialog community-dialog"
      aria-label={p.title}
      onClose={p.close}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          if (!p.busy && p.allowClose?.() !== false) dialog.close();
        }
      }}
      onCancel={(e) => {
        if (p.busy || p.allowClose?.() === false) e.preventDefault();
      }}
      onClick={(e) => {
        if (!p.busy && e.target === dialog) {
          const r = dialog.getBoundingClientRect();
          if (
            (e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom) &&
            p.allowClose?.() !== false
          )
            dismissShareBackdrop(e);
        }
      }}
    >
      <header>
        {p.heading ?? <h2>{p.title}</h2>}
        <button
          class="btn-close"
          disabled={p.busy}
          aria-label="Close"
          onClick={() => {
            if (p.allowClose?.() !== false) dialog.close();
          }}
        />
      </header>
      {p.children}
    </dialog>
  );
}

export function FollowButton(p: {
  author: Row;
  changed: () => void;
  following?: boolean;
}) {
  const [busy, setBusy] = createSignal(false),
    [prompt, setPrompt] = createSignal(false),
    [error, setError] = createSignal("");
  async function toggle() {
    if (!auth()) return setPrompt(true);
    if (busy()) return;
    setBusy(true);
    try {
      await json(
        "/community/authors/" + encodeURIComponent(p.author.handle) + "/follow",
        "PUT",
        { following: !p.following, email: false },
      );
      await p.changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        class="btn btn-sm btn-outline-secondary community-follow"
        disabled={busy()}
        aria-pressed={!!p.following}
        aria-label={(p.following ? "Unfollow " : "Follow ") + p.author.name}
        onClick={toggle}
      >
        {p.following ? "Unfollow" : "Follow"}
      </button>
      <Show when={prompt()}>
        <ReaderSignInPrompt
          close={() => setPrompt(false)}
          reason="to follow this author."
        />
      </Show>
      <Show when={error()}>
        <span role="alert">{error()}</span>
      </Show>
    </>
  );
}

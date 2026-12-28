import { communityMediaUrl as mediaUrl } from "../../shared/api-path";
import { DialogHeading } from "../../shared/dialog-heading";
import { createSignal, onMount, Show, type JSX } from "solid-js";
import { Icon } from "../../shared/icon";
import { auth, json, type Row } from "../../shared/data";
import { dismissDialogBackdrop } from "../reader/dialog-events";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";

export { mediaUrl };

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

export function CommunityComposeLink(p: { author?: Row; open: () => void }) {
  return <button type="button" class="community-compose-link" onClick={p.open}>
    <Avatar author={p.author} /> What's on your mind?
  </button>;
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
        if (!p.busy) dismissDialogBackdrop(e, p.allowClose);
      }}
    >
      <DialogHeading customHeading={p.heading} disabled={p.busy} onClose={() => {
        if (p.allowClose?.() !== false) dialog.close();
      }}>{p.title}</DialogHeading>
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
        { following: !p.following },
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

import { readerApiPath } from "../../shared/api-path";
import { writePublishedContent } from "../admin/published-content-write";
import { PublishingMarkdown, type MarkdownControls } from "../../shared/publishing-markdown";
import { siteBrand } from "../../shared/site-brand";
import { MarkdownToolbar } from "../../shared/markdown-toolbar";
import {
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { accountHeaders, auth, json } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { promptGoogleSignIn } from "../account/google-sign-in";

export type ShareDraft = {
  path: string;
  title: string;
  arabic: string;
  english: string;
  image?: Blob;
  description?: string;
};

export function containShareArrowKey(event: KeyboardEvent) {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key))
    event.stopPropagation();
}

export function dismissShareBackdrop(
  event: MouseEvent & { currentTarget: HTMLDialogElement },
) {
  if (event.target !== event.currentTarget) return;
  const box = event.currentTarget.getBoundingClientRect();
  if (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  )
    event.currentTarget.close();
}

let lastCaption: { url: string; uid?: string; value: string } | undefined;

export function ShareComposer(p: { draft: ShareDraft; close: () => void }) {
  let dialog!: HTMLDialogElement;
  const draft = p.draft;
  const url = new URL(draft.path, location.origin);
  const imageUrl = draft.image && URL.createObjectURL(draft.image);
  const [caption, setCaption] = createSignal(
    draft.image
      ? ""
      : lastCaption?.url === url.href && lastCaption.uid === auth()?.uid
        ? lastCaption.value
        : [draft.arabic, draft.english].filter(Boolean).join("\n\n"),
  );
  const [user] = createSignal(auth()?.uid);
  const [profile, setProfile] = createSignal<{ publicName?: string; name?: string }>();
  const [preview, setPreview] = createSignal<{ title?: string; description?: string }>();
  createEffect(() => {
    const uid = user();
    setProfile(undefined);
    if (!uid) return;
    let active = true;
    onCleanup(() => { active = false; });
    void json("/community/me").then(result => {
      if (active) setProfile(result.author);
    }).catch(() => {});
  });
  onMount(() => {
    if (imageUrl) return;
    let active = true;
    onCleanup(() => { active = false; });
    void json("/community/link-preview?url=" + encodeURIComponent(url.href))
      .then(result => { if (active) setPreview(result); })
      .catch(() => {});
  });
  const [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal("");
  const [posted, setPosted] = createSignal<{ url: string; pending: boolean }>();
  let uploaded = "",
    owner = user();
  let rich: MarkdownControls | undefined;
  onMount(() => dialog.showModal());
  onCleanup(() => {
    if (!draft.image)
      lastCaption = posted()
        ? undefined
        : { url: url.href, uid: owner, value: caption() };
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  });
  async function publish(event: SubmitEvent) {
    event.preventDefault();
    if (busy() || posted()) return;
    const account = auth();
    if (!account) {
      void promptGoogleSignIn();
      setStatus("Sign in to post.");
      return;
    }
    if (owner && account.uid !== owner) {
      setStatus("The signed-in account has changed. Reopen Share to post.");
      return;
    }
    owner = account.uid;
    setBusy(true);
    setStatus("Posting…");
    try {
      if (draft.image && !uploaded) {
        const response = await fetch(readerApiPath("/community/media"), {
          method: "POST",
          headers: {
            "Content-Type": "image/png",
            ...accountHeaders(account),
          },
          body: draft.image,
        });
        const media = await response.json();
        if (!response.ok || !media.url)
          throw Error(media.error || "Unable to upload the image.");
        uploaded = media.url;
      }
      if (auth()?.uid !== owner)
        throw Error("Account changed. Reopen Share to post.");
      const markdown = [
        caption().trim(),
        uploaded && "![Shared image](" + uploaded + ")",
        url.href,
      ]
        .filter(Boolean)
        .join("\n\n");
      const { post } = await writePublishedContent("Post", "/community/posts", "POST", {
        kind: "note",
        title: "",
        markdown,
        tags: "",
        notifyEmail: false,
        action: "publish",
      });
      const pending = post.status === "pending";
      setPosted({ pending, url: pending ? "/community/mine" : post.url });
      setStatus(pending ? "Submitted for review." : "Your post is published.");
      setCaption("");
    } catch (error) {
      setStatus(
        error instanceof Error ? error.message : "Unable to publish your post.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      class="ui-dialog share-composer"
      aria-label="Share a Community post"
      onClose={p.close}
      onClick={(e) => {
        if (!busy()) dismissShareBackdrop(e);
      }}
      onCancel={(e) => {
        if (busy()) e.preventDefault();
      }}
    >
      <form onSubmit={publish}>
        <header class="share-composer-heading">
          <Icon name="people" />
          <div>
            <strong>
              {profile()?.publicName || profile()?.name || "Share a post"}
            </strong>
            <small>Public post</small>
          </div>
          <button
            type="button"
            disabled={busy()}
            aria-label="Close post editor"
            onClick={() => dialog.close()}
          >
            <Icon name="x-lg" />
          </button>
        </header>
        <label class="share-post-label" for="share-post-caption">
          Post text
        </label>
        <div>
          <div class="community-post-toolbar">
            <MarkdownToolbar label="Post formatting" format={(command, value) => rich?.format(command, value)} />
          </div>
          <PublishingMarkdown numbered id="share-post-caption" label="Post text" placeholder="Add your thoughts…"
            autofocus value={caption()} maxLength={10000} disabled={busy() || !!posted()}
            controls={controls => rich = controls} change={setCaption} />
        </div>
        <Show
          when={imageUrl}
          fallback={
            <a
              class="share-source-preview"
              href={url.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              <img
                alt=""
                src={siteBrand(url.pathname).logo}
              />
              <span>
                <small>{url.hostname}</small>
                <strong dir="auto">
                  {preview()?.title && preview()?.title !== url.hostname
                    ? preview()?.title
                    : draft.title}
                </strong>
                <span dir="auto">
                  {preview()?.description ||
                    (
                      draft.description ??
                      (draft.english || draft.arabic)
                    ).slice(0, 600)}
                </span>
              </span>
            </a>
          }
        >
          <img class="share-image-preview" src={imageUrl} alt={draft.title} />
        </Show>
        <footer>
          <a href="/community" target="_blank" rel="noopener">
            Community
          </a>
          <button
            type="button"
            class="btn btn-outline-secondary"
            disabled={busy()}
            onClick={() => dialog.close()}
          >
            Cancel
          </button>
          <button
            type="submit"
            class="btn btn-primary"
            disabled={busy() || !!posted()}
          >
            {busy() ? "Posting…" : "Post"}
          </button>
        </footer>
        <p role="status">
          {status()}{" "}
          <Show when={posted()}>
            {(result) => (
              <a href={result().url} target="_blank" rel="noopener">
                {result().pending ? "View My Profile" : "View post"}
              </a>
            )}
          </Show>
        </p>
      </form>
    </dialog>
  );
}

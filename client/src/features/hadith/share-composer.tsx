import { MarkdownToolbar } from "../../shared/markdown-toolbar";
import {
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { auth, json } from "../../shared/data";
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
  let dialog!: HTMLDialogElement, editor!: HTMLTextAreaElement;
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
  const [editorReady, setEditorReady] = createSignal(false);
  let modeSlot!: HTMLSpanElement;
  let rich: ReturnType<typeof import("../community/share-editor").install> | undefined;
  onMount(async () => {
    dialog.showModal();
    const initialFocus = document.activeElement;
    try {
      const { install } = await import("../community/share-editor");
      if (!editor.isConnected) return;
      rich = install(editor, modeSlot);
    } catch {
      setStatus(
        "Formatted editing could not load. You can still edit the Markdown.",
      );
    }
    if (!editor.isConnected) return;
    setEditorReady(true);
    if (document.activeElement === initialFocus)
      editor.focus({ preventScroll: true });
  });
  onCleanup(() => {
    if (!draft.image)
      lastCaption = posted()
        ? undefined
        : { url: url.href, uid: owner, value: caption() };
    rich?.dispose();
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
        const response = await fetch("/api/v1/community/media", {
          method: "POST",
          headers: {
            "Content-Type": "image/png",
            Authorization: "Bearer " + account.token,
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
      const { post } = await json("/community/posts", "POST", {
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
        <div hidden={!editorReady()}>
          <div class="community-post-toolbar">
            <MarkdownToolbar label="Post formatting" format={(command, value) => rich?.format(command, value)} />
            <span ref={modeSlot} />
          </div>
          <textarea
            id="share-post-caption"
            ref={editor}
            aria-label="Post text"
            dir="auto"
            rows={4}
            maxLength={10000}
            placeholder="Add your thoughts…"
            disabled={busy() || !!posted()}
            value={caption()}
            onInput={(e) => setCaption(e.currentTarget.value)}
          />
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
                src={
                  url.pathname.includes("quran")
                    ? "/static/img/quran-icon.svg"
                    : "/static/img/logo2.svg"
                }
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

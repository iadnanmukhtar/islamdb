import { expandCommunityReference } from "./community-reference";
import { createSignal, onMount, onCleanup, Show } from "solid-js";
import { auth, json, type Row } from "../../shared/data";
import { html } from "../../shared/text";
import { Icon } from "../../shell/unlocked-shell";
import { CommunityImage } from "./wall-media";
import { Avatar, WallDialog, mediaUrl } from "./wall-controls";
import { SignInButton } from "../account/sign-in-button";

export function WallComposer(p: {
  post?: Row;
  author?: Row;
  draft?: Row;
  close: (draft?: Row) => void;
  deleted: () => void;
  saved: (post: Row) => void;
}) {
  let editor!: HTMLTextAreaElement, file!: HTMLInputElement;
  const [text, setText] = createSignal(
      p.post?.markdown ?? p.draft?.markdown ?? "",
    ),
    [title, setTitle] = createSignal(
      p.post?.draftTitle ?? p.post?.title ?? p.draft?.title ?? "",
    ),
    [cover, setCover] = createSignal(
      p.post?.coverUrl ?? p.draft?.coverUrl ?? "",
    );
  const [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal(""),
    [preview, setPreview] = createSignal(""),
    [link, setLink] = createSignal(""),
    [linkMode, setLinkMode] = createSignal("");
  let rich: { dispose(): void; hydrate(): void } | undefined;
  onMount(async () => {
    const { install } = await import("./share-editor");
    if (editor.isConnected) rich = install(editor);
  });
  onCleanup(() => rich?.dispose());
  function insert(value: string) {
    setText([text(), value].filter(Boolean).join("\n\n"));
    editor.value = text();
    rich?.hydrate();
    setPreview("");
  }
  async function work(fn: () => Promise<void>) {
    if (busy()) return;
    if (!auth()) {
      setStatus("Sign in to participate.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      await fn();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function upload(f: File, isCover = false) {
    return work(async () => {
      const res = await fetch("/api/v1/community/media", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + auth()!.token,
          "Content-Type": f.type,
        },
        body: f,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Upload failed.");
      if (isCover) setCover(data.url);
      else insert("![Image](" + data.url + ")");
    });
  }
  function allowClose() {
    return (
      !p.post ||
      (text() === p.post.markdown &&
        title() === (p.post.draftTitle ?? p.post.title ?? "") &&
        cover() === (p.post.coverUrl || "")) ||
      confirm("Discard unsaved post changes?")
    );
  }
  function close() {
    if (!busy())
      p.close(
        p.post
          ? undefined
          : { title: title(), markdown: text(), coverUrl: cover() },
      );
  }
  return (
    <WallDialog
      title={p.post ? "Edit post" : "Share a post"}
      heading={<div class="community-composer-heading">
        <Avatar author={p.author} />
        <div>
          <strong>{p.author?.publicName || p.author?.name || (p.post ? "Edit post" : "Share a post")}</strong>
          <small><Icon name="globe2" /> {p.post && p.post.status !== "published" ? "Private draft" : "Public post"}</small>
        </div>
      </div>}
      close={close}
      allowClose={allowClose}
      busy={busy()}
    >
      <form
        class="ux-system community-wall-composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text().trim()) return;
          void work(async () => {
            const { post } = await json(
              "/community/posts" + (p.post ? "/" + p.post.id : ""),
              p.post ? "PUT" : "POST",
              {
                kind: "note",
                ...(p.post?.convertToNote && { convertToNote: true }),
                version: p.post?.version,
                title: title(),
                markdown: text(),
                tags: p.post?.tags || "",
                coverUrl: cover(),
                notifyEmail: false,
                action:
                  p.post && p.post.status !== "published" ? "draft" : "publish",
              },
            );
            p.saved(post);
          });
        }}
      >
        <details class="community-post-options" open={!!(title() || cover())}>
          <summary class="ui-disclosure-summary">
            Title and cover <small>(optional)</small>
          </summary>
          <label>
            Title (optional)
            <input
              class="form-control form-control-sm" dir="auto" placeholder="Leave blank for no visible title"
              maxlength={240}
              value={title()}
              onInput={(e) => setTitle(e.currentTarget.value)}
            />
          </label>
          <label>
            Cover image
            <input
              class="form-control form-control-sm" type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              disabled={busy()}
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                if (f) void upload(f, true);
              }}
            />
          </label>
          <Show when={cover()}>
            <CommunityImage src={mediaUrl(cover())} alt="Post cover" private />
            <button type="button" onClick={() => setCover("")}>
              Remove cover
            </button>
          </Show>
        </details>
        <textarea
          ref={editor}
          rows={6}
          maxlength={10000}
          dir="auto"
          aria-label="Post text"
          placeholder="What's on your mind?"
          value={text()}
          onInput={(e) => {
            setText(e.currentTarget.value);
            void expandCommunityReference(editor, e as InputEvent);
            setPreview("");
          }}
        />
        <div class="reading-action-bar community-composer-media">
          <button type="button" disabled={busy()} onClick={() => file.click()}>
            <Icon name="image" /> Image
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) void upload(f);
            }}
          />
          {["Link", "Video"].map((mode) => (
            <button
              type="button"
              disabled={busy()}
              onClick={() => setLinkMode(mode)}
            >
              <Icon name={mode === "Link" ? "link-45deg" : "play-btn"} /> {mode}
            </button>
          ))}
        </div>
        <Show when={linkMode()}>
          <label>
            {linkMode()} URL
            <input
              type="url"
              value={link()}
              onInput={(e) => setLink(e.currentTarget.value)}
            />
          </label>
          <button
            type="button"
            disabled={busy()}
            onClick={() =>
              work(async () => {
                await json("/community/link-preview", "POST", { url: link() });
                insert(link());
                setLink("");
                setLinkMode("");
              })
            }
          >
            Add preview
          </button>
        </Show>
        <Show when={preview()}>
          <div class="prose" innerHTML={html(preview())} />
        </Show>
        <footer>
          <Show when={!p.post}>
            <a class="ux-text-action" href="/community/write?kind=article"><Icon name="file-earmark-text" /> Write an article</a>
          </Show>
          <div class="community-posting-actions">
          <Show when={text().trim()}>
            <button class="ux-secondary-action"
              type="button"
              disabled={busy()}
              onClick={() =>
                preview()
                  ? setPreview("")
                  : work(async () =>
                      setPreview(
                        (
                          await json("/community/preview", "POST", {
                            markdown: text(),
                            kind: "note",
                          })
                        ).html,
                      ),
                    )
              }
            >
              {preview() ? "Hide preview" : "Preview"}
            </button>
          </Show>
          <button
            type="button"
            disabled={busy()}
            class="ux-text-action"
            onClick={() => {
              if (allowClose()) close();
            }}
          >
            Cancel
          </button>
          <button class="ux-primary-action" disabled={busy() || !text().trim()}>
            {busy() ? "Saving…" : p.post ? "Update post" : "Post"}
          </button>
          </div>
        </footer>
        <Show when={p.post && !p.post.convertToNote}>
          <div class="reading-action-bar">
            <button
              type="button"
              disabled={busy()}
              onClick={() => {
                sessionStorage.setItem(
                  "community-convert-" + p.post!.id,
                  JSON.stringify({
                    uid: auth()?.uid,
                    version: p.post!.version,
                    title: title(),
                    markdown: text(),
                    coverUrl: cover(),
                  }),
                );
                location.assign(
                  "/community/write?post=" + p.post!.id + "&convert=1",
                );
              }}
            >
              Convert to Article
            </button>
            <button
              type="button"
              disabled={busy()}
              onClick={() => {
                if (
                  confirm(
                    "Delete this post and remove its discussion from the site?",
                  )
                )
                  void work(async () => {
                    await json("/community/posts/" + p.post!.id, "DELETE", {
                      version: p.post!.version,
                    });
                    p.deleted();
                  });
              }}
            >
              Delete post
            </button>
          </div>
        </Show>
        <Show when={status()}><p role="status">
          {status()}{" "}
          <Show when={status() === "Sign in to participate."}>
            <SignInButton>Sign in</SignInButton>
          </Show>
        </p></Show>
      </form>
    </WallDialog>
  );
}

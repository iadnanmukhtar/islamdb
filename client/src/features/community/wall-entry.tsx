import { WallDiscussion } from "./wall-discussion";
import { useWallReactions, WallReactionButtons } from "./wall-reactions";
import { createSignal, For, Show } from "solid-js";
import { auth, json, type Row } from "../../shared/data";
import { arabicRunsHtml, html } from "../../shared/text";
import { Icon } from "../../shared/icon";
import { EntryCover, wallMedia } from "./wall-media";
import { printReading } from "../reader/print-reading";
import { Avatar, FollowButton } from "./wall-controls";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";
import { ShareOptions } from "../hadith/share-options";

export function normalizeWallTag(value: string) {
  return value.trim().replace(/^#+/, "").trim().toLowerCase();
}

export function microType(item: Row) {
  return ["title", "revision"].includes(item.microinteraction)
    ? item.microinteraction
    : item.kind === "like"
      ? item.activity + ":" + item.likeSource
      : "";
}

export function WallEntry(p: {
  item: Row;
  account?: Row;
  signed: boolean;
  changed: () => void;
  edit: (r: Row) => void;
  tagHref: (tag: string) => string;
}) {
  const r = p.item,
    privatePost = r.status && r.status !== "published",
    kind = r.activity === "comment" ? "comment" : r.kind;
  const href = privatePost
    ? "/community/write?edit=" + r.id
    : r.url || r.hadithUrl;
  const authorUrl = "/community/@" + r.author.handle;
  const reactions = useWallReactions(),
    state = () => reactions.read(r),
    setState = (patch: Row) => reactions.update(r, patch),
    [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal("");
  const [prompt, setPrompt] = createSignal(false),
    [comments, setComments] = createSignal(false),
    [share, setShare] = createSignal(false);
  const date = new Date(
    r.publicationDate ? r.publicationDate + "T12:00:00Z" : r.activityAt,
  );
  const age = Date.now() - date.getTime();
  const dateLabel =
    !r.publicationDate && age >= 0 && age < 86400000
      ? age < 3600000
        ? Math.max(1, Math.floor(age / 60000)) + "m ago"
        : Math.floor(age / 3600000) + "h ago"
      : Number.isFinite(date.getTime())
        ? date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            ...(r.publicationDate && { year: "numeric" }),
          })
        : "";
  async function change(action: string, payload: Row) {
    if (!auth()) return setPrompt(true);
    if (busy()) return;
    setBusy(true);
    try {
      const target =
        action === "visibility"
          ? (r.activity || "post") + "/" + r.id
          : r.likeSource + "/" + (r.likeId || r.id);
      const result = await json(
        "/community/" + action + "/" + target,
        "PUT",
        payload,
      );
      setState({ ...state(), ...result });
      if (action === "visibility" || (action === "reposts" && !result.reposted))
        p.changed();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const menu = () => (
    <>
      <Show when={r.hiddenFromOthers}>
        <span
          role="img"
          aria-label="Hidden from others"
          title="Hidden from others"
        >
          <Icon name="eye-slash" />
        </span>
      </Show>
      <details
        class="community-entry-menu"
        name="community-entry-menu"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.open = false;
            e.currentTarget.querySelector("summary")?.focus();
          }
        }}
      >
        <summary aria-label="More actions">
          <Icon name="three-dots" />
        </summary>
        <div>
          <a href={microType(r) ? r.hadithUrl || href : href}>Open</a>
          <Show
            when={
              ["article", "note"].includes(kind) &&
              !microType(r) &&
              (!r.activity || r.activity === "post")
            }
          >
            <button
              disabled={busy()}
              onClick={async () => {
                setBusy(true);
                try {
                  const { post } = await json("/community/posts/" + r.id);
                  const body = document.createElement("div");
                  body.innerHTML = html(post.html);
                  await printReading(
                    body,
                    post.title || post.shareTitle || "Community post",
                  );
                } catch (e) {
                  setStatus((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Print
            </button>
          </Show>
          <Show when={r.canEdit}>
            <button onClick={() => p.edit(r)}>Edit</button>
          </Show>
          <Show when={r.canHide}>
            <button
              disabled={busy()}
              onClick={() =>
                change("visibility", { hidden: !r.hiddenFromOthers })
              }
            >
              {r.hiddenFromOthers ? "Unhide" : "Hide from others"}
            </button>
          </Show>
          <Show when={r.canDeleteRepost}>
            <button onClick={() => change("reposts", { reposted: false })}>
              Undo repost
            </button>
          </Show>
        </div>
      </details>
    </>
  );
  const author = () => (
    <a href={authorUrl} dir="auto">
      {r.author.name}
    </a>
  );
  const time = () => (
    <time datetime={r.activityAt} title={date.toLocaleString()}>
      {dateLabel}
    </time>
  );
  const media = wallMedia(r.coverUrl, r.mediaHtml);
  const excerpt = (text: string) => kind === "article"
    ? <p class="community-article-excerpt" dir="auto" innerHTML={arabicRunsHtml(text || "")} />
    : <p dir="auto">{text}</p>;
  const copy = () => (
    <>
      <Show when={media.slides.length}>
        <div class="community-cover-byline">
          <Avatar author={r.author} />
          <div>
            {author()}
            <small>@{r.author.handle}</small>
          </div>
          <Show when={p.account?.author?.handle !== r.author.handle}>
            <FollowButton
              author={r.author}
              following={p.account?.subscriptions?.some(
                (a: Row) => a.handle === r.author.handle,
              )}
              changed={p.changed}
            />
          </Show>
        </div>
        <Show when={r.category}>
          <span class="community-cover-category ux-pill">{r.category}</span>
        </Show>
      </Show>
      <Show when={r.title}>
        <h2 dir="auto">
          <a href={href}>{r.title}</a>
        </h2>
      </Show>
      <Show when={r.subtitle}>{excerpt(r.subtitle)}</Show>
      <Show
        when={
          !media.slides.length && (kind === "comment" ? r.html : r.feedHtml)
        }
        fallback={excerpt(r.excerpt)}
      >
        {(body) => <div class="prose" classList={{ "community-article-excerpt": kind === "article" }} dir="auto" innerHTML={html(body())} />}
      </Show>
      <Show when={media.slides.length && !r.title}>
        <a href={href}>Read post</a>
      </Show>
    </>
  );
  return (
    <article
      class="community-wall-entry"
      classList={{ "community-micro-entry": !!microType(r) }}
    >
      <Show
        when={!microType(r)}
        fallback={
          <>
            <Avatar author={r.author} />
            <div>
              {author()}{" "}
              {r.microinteraction === "revision"
                ? "revised"
                : r.microinteraction === "title"
                  ? "titled"
                  : "liked"}{" "}
              <a href={r.microinteraction ? r.hadithUrl : href}>
                {r.microinteraction
                  ? r.hadithTitle
                  : (r.title || "a post").replace(/^Liked\s+/i, "")}
              </a>{" "}
              {r.sourceRef || r.hadithRef
                ? " · " + (r.sourceRef || r.hadithRef)
                : ""}{" "}
              · {time()}
            </div>
            {menu()}
          </>
        }
      >
        <Show when={r.repostedBy}>
          <small>
            Reposted by{" "}
            <a href={"/community/@" + r.repostedBy.handle}>
              {r.repostedBy.name}
            </a>
          </small>
        </Show>
        <header>
          <Avatar author={r.author} />
          <div>
            {author()}
            <small>
              {kind === "article"
                ? "Article"
                : kind === "comment"
                  ? "In conversation"
                  : "Post"}{" "}
              · {time()} {r.category && " · " + r.category}
            </small>
          </div>
          <Show when={privatePost}>
            <span class="ux-pill">
              {(
                {
                  draft: "Unpublished Draft",
                  pending: "Awaiting review",
                  private: "Hidden from others",
                } as Record<string, string>
              )[r.status] || "Hidden"}
            </span>
          </Show>
          {menu()}
        </header>
        <Show when={privatePost}>
          <p>
            Only you can see this unpublished{" "}
            {kind === "article" ? "article" : "post"}.
          </p>
        </Show>
        <Show when={media.slides.length} fallback={copy()}>
          <EntryCover slides={media.slides} private={!!privatePost} href={href}>
            {copy()}
          </EntryCover>
        </Show>
        <Show when={media.rest}>
          <div class="prose" innerHTML={media.rest} />
        </Show>
        <div class="community-tags">
          <For
            each={[...new Set<string>(String(r.tags || "").split(",").map(normalizeWallTag).filter(Boolean))].slice(0, 5)}
          >
            {tag => <a class="ux-pill" href={p.tagHref(tag)}>{tag}</a>}
          </For>
        </div>
        <div class="reading-action-bar community-entry-actions">
          <Show when={r.likeSource && !privatePost}>
            <WallReactionButtons
              item={r}
              reply={() => setComments(!comments())}
              expanded={comments()}
              removed={p.changed}
            />
          </Show>
          <Show when={!privatePost && ["article", "note"].includes(kind)}>
            <button
              aria-label="Share"
              title="Share"
              onClick={() => setShare(true)}
            >
              <Icon name="share" />
            </button>
          </Show>
          <Show when={r.likeSource && !privatePost}>
            <button
              class="community-comment-toggle"
              aria-expanded={comments()}
              onClick={() => setComments(!comments())}
            >
              {comments()
                ? "Hide comments"
                : state().commentCount
                  ? "View comments (" + state().commentCount + ")"
                  : "Add a comment"}
            </button>
          </Show>
        </div>
        <Show when={comments()}>
          <WallDiscussion
            item={r}
            signed={p.signed}
            posted={() =>
              setState({
                ...state(),
                commentCount: Number(state().commentCount || 0) + 1,
              })
            }
          />
        </Show>
        <Show when={share()}>
          <ShareOptions
            title={r.shareTitle || r.title || "Community post"}
            text={r.excerpt || ""}
            path={r.shareUrl || href}
            draft={{
              path: href,
              title: r.shareTitle || "Community post",
              arabic: "",
              english: "",
            }}
            close={() => setShare(false)}
          />
        </Show>
      </Show>
      <Show when={prompt()}>
        <ReaderSignInPrompt
          close={() => setPrompt(false)}
          reason="to participate in Community."
        />
      </Show>
      <Show when={status()}>
        <p role="alert">{status()}</p>
      </Show>
    </article>
  );
}

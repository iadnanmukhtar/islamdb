import { useWallReactions, WallReactionButtons } from "./wall-reactions";
import { createMemo, createSignal, For, Show, onMount } from "solid-js";
import { auth, json, type Row } from "../../shared/data";
import { html } from "../../shared/text";
import { Icon } from "../../shell/unlocked-shell";
import { EntryCover, wallMedia } from "./wall-media";
import { printReading } from "../reader/print-reading";
import { Avatar, FollowButton } from "./wall-controls";
import { ReaderSignInPrompt } from "../library/home-reminder-discussion";
import { SignInButton } from "../account/sign-in-button";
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

export function WallDiscussion(p: { item: Row; signed: boolean; detailCount?: (count:number)=>void; posted: () => void }) {
  const [rows, setRows] = createSignal<Row[]>([]),
    [more, setMore] = createSignal(false),
    [offset, setOffset] = createSignal(0);
  const [reply, setReply] = createSignal<Row>(),
    [body, setBody] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal("");
  const [editing,setEditing]=createSignal<Row>(), [editText,setEditText]=createSignal("");
  async function changeComment(row:Row, action:"edit"|"delete"|"report") {
    if (busy()) return;
    if (action==="delete" && !confirm("Remove this reflection?")) return;
    const reason=action==="report" ? prompt("Why are you reporting this content?") : "";
    if(action==="report" && !reason?.trim()) return;
    setBusy(true);
    try {
      if(action==="report") {
        await json("/community/posts/"+p.item.id+"/report","POST",{reason,commentId:row.id});
        setStatus("Report submitted to moderators.");
      } else {
        await json((blog?"/blog-comments/":"/community/comments/")+row.id,action==="edit"?"PUT":"DELETE",action==="edit"?{text:editText()}:undefined);
        setEditing(undefined);
        if(reply()?.id===row.id)setReply(undefined);
        await read();
      }
    } catch(e){setStatus((e as Error).message);}
    finally {setBusy(false);}
  }
  let textarea: HTMLTextAreaElement | undefined;
  const blog =
    p.item.blogCommentSlug &&
    "/blog-comments/" + encodeURIComponent(p.item.blogCommentSlug);
  const postComments = p.detailCount && "/community/posts/" + p.item.id + "/comments";
  const path = (r: Row) =>
    "/community/discussion/" + r.likeSource + "/" + (r.likeId || r.id);
  async function read(append = false) {
    try {
      const data = await json(
        blog || postComments || path(p.item) + "?offset=" + (append ? offset() : 0),
      );
      const batch = blog
        ? data.map((r: Row) => ({
            ...r,
            author: r.user,
            likeSource: "blog_comments",
            likeId: r.id,
            liked: r.userVote === "up",
            disliked: r.userVote === "down",
            likeCount: r.upVote,
            dislikeCount: r.downVote,
          }))
        : postComments ? data.comments : data.items;
      setRows(append ? [...rows(), ...batch] : batch);
      p.detailCount?.(batch.filter((r:Row)=>!r.deleted).length);
      setMore(!!data.hasMore);
      setOffset(data.offset || 0);
      setStatus(rows().length ? "" : "Be the first to reply.");
    } catch (e) {
      setStatus((e as Error).message);
    }
  }
  async function post(e: SubmitEvent) {
    e.preventDefault();
    if (busy() || !body().trim()) return;
    setBusy(true);
    try {
      await json(
        blog || postComments || path(reply() || p.item),
        "POST",
        blog
          ? { text: body(), parentId: reply()?.id || null }
          : { markdown: body(), ...(postComments && {parentId:reply()?.id}) },
      );
      setBody("");
      setReply(undefined);
      p.posted();
      await read();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const thread = createMemo(() => {
    const all = rows(),
      ids = new Set(all.map((r) => r.id)),
      children = new Map<unknown, Row[]>(),
      seen = new Set(),
      ordered: Row[] = [];
    for (const row of all) {
      const key = ids.has(row.parentId) ? row.parentId : null;
      const siblings = children.get(key) || [];
      siblings.push(row);
      children.set(key, siblings);
    }
    function append(row: Row) {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      ordered.push(row);
      for (const child of children.get(row.id) || []) append(child);
    }
    for (const row of children.get(null) || []) append(row);
    for (const row of all) append(row);
    return ordered;
  });
  onMount(() => {
    void read().then(()=>{if(p.detailCount && /^#comment-\d+$/.test(location.hash))document.getElementById(location.hash.slice(1))?.scrollIntoView();});
  });
  return (
    <section
      aria-label="Replies"
      class="community-discussion"
    >
      <For each={thread()}>
        {(r) => (
          <div
            id={"comment-" + r.id}
            class="community-comment"
            classList={{ "community-comment-reply": !!r.parentId }}
          >
            <strong>{r.author?.name}</strong>
            <div
              dir="auto"
              innerHTML={html(
                r.deleted ? "This reflection was deleted." : r.html || "",
              )}
            />
            <Show when={!r.deleted}>
              <Show when={editing()?.id===r.id}><label>Edit reflection<textarea rows={3} value={editText()} onInput={e=>setEditText(e.currentTarget.value)}/></label><button disabled={busy() || !editText().trim()} onClick={()=>changeComment(r,"edit")}>Save changes</button><button onClick={()=>setEditing(undefined)}>Cancel edit</button></Show>
              <div class="reading-action-bar community-entry-actions">
                <WallReactionButtons
                  item={r}
                  reply={() => {
                    setReply(r);
                    textarea?.focus();
                  }}
                />
                <Show when={p.detailCount && r.canEdit && blog}><button onClick={()=>{setEditing(r);setEditText(r.text);}}>Edit</button></Show>
                <Show when={p.detailCount && r.canDelete}><button disabled={busy()} onClick={()=>changeComment(r,"delete")}>Delete</button></Show>
                <Show when={p.detailCount && p.item.moderationEnabled && p.signed && !blog}><button disabled={busy()} onClick={()=>changeComment(r,"report")}>Report</button></Show>
              </div>
            </Show>
          </div>
        )}
      </For>
      <Show when={more()}>
        <button
          disabled={busy()}
          onClick={async () => {
            setBusy(true);
            try {
              await read(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          Load more replies
        </button>
      </Show>
      <p role="status">{status()}</p>
      <Show
        when={p.signed}
        fallback={
          <p>
            <SignInButton>Sign in</SignInButton> to add or reply to reflections.
          </p>
        }
      >
        <form onSubmit={post}>
          <Show when={reply()}>
            {(r) => (
              <p>
                Replying to {r().author.name}{" "}
                <button type="button" onClick={() => setReply(undefined)}>
                  Cancel reply
                </button>
              </p>
            )}
          </Show>
          <textarea
            ref={textarea}
            required
            maxlength={10000}
            dir="auto"
            aria-label="Write a reply"
            class="form-control"
            rows={3}
            placeholder="Write a reply…"
            value={body()}
            onInput={(e) => setBody(e.currentTarget.value)}
          />
          <button
            class="btn btn-sm btn-primary"
            disabled={busy() || !body().trim()}
          >
            Post
          </button>
        </form>
      </Show>
    </section>
  );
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
      <Show when={r.subtitle}>
        <p dir="auto">{r.subtitle}</p>
      </Show>
      <Show
        when={
          !media.slides.length && (kind === "comment" ? r.html : r.feedHtml)
        }
        fallback={<p dir="auto">{r.excerpt}</p>}
      >
        {(body) => <div class="prose" dir="auto" innerHTML={html(body())} />}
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

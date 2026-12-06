import { writePublishedContent } from "../admin/published-content-write";
import { FeedbackMessage } from "../../shared/feedback-message";
import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { json, type Row } from "../../shared/data";
import { DiscussionActions, DiscussionComposer, DiscussionEntry, emptyDiscussion, orderedReplies } from "../discussion/discussion";
import { SignInButton } from "../account/sign-in-button";
import { WallReactionButtons } from "./wall-reactions";

export function WallDiscussion(p: { item: Row; signed: boolean; detailCount?: (count:number)=>void; posted: () => void }) {
  const [rows, setRows] = createSignal<Row[]>([]),
    [more, setMore] = createSignal(false),
    [offset, setOffset] = createSignal(0);
  const [reply, setReply] = createSignal<Row>(),
    [body, setBody] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [status, setStatus] = createSignal("Loading reflections…"),
    [failedRead, setFailedRead] = createSignal<{ append: boolean }>();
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
        await writePublishedContent("Reflection", (blog?"/blog-comments/":"/community/comments/")+row.id,action==="edit"?"PUT":"DELETE",action==="edit"?{text:editText()}:undefined);
        setEditing(undefined);
        if(reply()?.id===row.id)setReply(undefined);
        await read();
      }
    } catch(e){setStatus((e as Error).message);}
    finally {setBusy(false);}
  }
  let textarea: HTMLElement | undefined;
  const blog =
    p.item.blogCommentSlug &&
    "/blog-comments/" + encodeURIComponent(p.item.blogCommentSlug);
  const postComments = p.detailCount && "/community/posts/" + p.item.id + "/comments";
  const path = (r: Row) =>
    "/community/discussion/" + r.likeSource + "/" + (r.likeId || r.id);
  async function read(append = false) {
    setFailedRead(undefined);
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
      setStatus(rows().length ? "" : emptyDiscussion);
    } catch (e) {
      setFailedRead({ append });
      setStatus((e as Error).message);
    }
  }
  async function post() {
    if (!p.signed || busy() || !body().trim()) return;
    setBusy(true);
    try {
      await writePublishedContent("Reflection",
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
  const thread = createMemo(() => orderedReplies(rows()));
  onMount(() => {
    void read().then(()=>{if(p.detailCount && /^#comment-\d+$/.test(location.hash))document.getElementById(location.hash.slice(1))?.scrollIntoView();});
  });
  return (
    <section
      aria-label="Replies"
      class="discussion-feed community-discussion"
    >
      <For each={thread()}>
        {(r) => (
          <DiscussionEntry id={"comment-" + r.id} author={r.author?.name} postedAt={r.ts ?? r.createdAt ?? r.activityAt} deleted={!!r.deleted} reply={!!r.parentId}
            rendered={r.html} text={r.text} prefix={`thread-${p.item.id}-${r.id}`}>
              <Show when={editing()?.id === r.id}>
                <DiscussionComposer value={editText()} busy={busy()} label="Edit reflection" placeholder="Edit reflection"
                  context="Edit reflection" cancelLabel="Cancel edit" cancel={() => setEditing(undefined)}
                  onInput={setEditText} submitLabel="Save changes" onSubmit={() => changeComment(r, "edit")} />
              </Show>
              <DiscussionActions>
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
              </DiscussionActions>
          </DiscussionEntry>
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
      <FeedbackMessage message={status()} error={!!failedRead()}
        retry={failedRead() ? () => void read(!!failedRead()?.append) : undefined} />
      <Show
        when={p.signed}
        fallback={
          <p>
            <SignInButton>Sign in</SignInButton> to add or reply to reflections.
          </p>
        }
      >
        <DiscussionComposer inputRef={el => textarea = el} value={body()} busy={busy()}
          label="Write a reply" placeholder="Write a reply…" onInput={setBody} onSubmit={post}
          context={reply() ? "Replying to " + reply()?.author?.name : undefined} cancelLabel="Cancel reply"
          cancel={() => setReply(undefined)} />
      </Show>
    </section>
  );
}

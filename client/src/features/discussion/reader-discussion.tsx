import { writePublishedContent } from "../admin/published-content-write";
import { FeedbackMessage } from "../../shared/feedback-message";
import { createResource, createSignal, createUniqueId, For, Show, Suspense } from "solid-js";
import { json, type Row } from "../../shared/data";
import { IconButton } from "../../shared/icon-button";
import { DiscussionActions, DiscussionComposer, DiscussionDisclosure, DiscussionEntry, emptyDiscussion, orderedReplies } from "./discussion";

export function ReaderDiscussion(p: {
  id: number;
  count: number;
  signed: boolean;
  onCount: (n: number) => void;
  requireSignIn: () => void;
  label?: string;
  elementId?: string;
  citation?: string;
  initiallyOpen?: boolean;
  detailPage?: boolean;
  content?: boolean;
  heading?: boolean;
}) {
  let textarea: HTMLElement | undefined;
  const disclosureId = createUniqueId();
  const [open, setOpen] = createSignal(!!p.initiallyOpen),
    [draft, setDraft] = createSignal(""),
    [reply, setReply] = createSignal<Row>(),
    [edit, setEdit] = createSignal<Row>(),
    [busy, setBusy] = createSignal(false),
    [message, setMessage] = createSignal("");
  const [thread, { refetch }] = createResource(
    () => open() && p.signed && p.id,
    async (id) => {
      try {
        const rows: Row[] = await json("/comments/" + id + "?type=" + (p.heading ? "toc" : p.content ? "content" : "hadith"));
        p.onCount(rows.filter((row) => !row.deleted).length);
        return { rows };
      } catch {
        return { error: "Reflections could not load." };
      }
    },
  );
  function reset() {
    setReply(undefined);
    setEdit(undefined);
    setDraft("");
  }
  async function change(path: string, method: string, body?: Row) {
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      if (path.endsWith("/vote")) await json(path, method, body);
      else await writePublishedContent("Comment", path, method, body);
      if (method !== "DELETE" && !path.endsWith("/vote")) reset();
      await refetch();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DiscussionDisclosure
      id={p.elementId || (p.content ? "content-comments-" + p.id : p.detailPage ? "comments" : "reflection-" + disclosureId)}
      title={p.label || (p.content ? "Reflect on this item" : "Reflect on this hadith")}
      count={p.count} signed={p.signed} initiallyOpen={p.initiallyOpen}
      onToggle={setOpen} requireSignIn={p.requireSignIn}>
      <section id={p.elementId || p.detailPage || p.content ? undefined : "comments"} class="discussion-feed">
        <Suspense fallback={<FeedbackMessage message="Loading reflections…" />}>
        <FeedbackMessage error message={thread()?.error} retry={() => refetch()} />
        <FeedbackMessage message={thread()?.rows?.length === 0 ? emptyDiscussion : undefined} />
        <For each={orderedReplies(thread()?.rows || [])}>
          {(r) => (
            <DiscussionEntry author={r.user?.name} postedAt={r.ts} deleted={!!r.deleted} reply={!!r.parentId} rendered={r.html} text={r.text} prefix={`reader-${p.id}-${r.id}`}>
              <Show when={p.signed}>
                <DiscussionActions>
                  <For each={["up", "down"]}>
                    {(direction) => (
                      <IconButton icon={"hand-thumbs-" + direction + (r.userVote === direction ? "-fill" : "")}
                        aria-pressed={r.userVote === direction}
                        label={"Vote " + direction}
                        disabled={busy()}
                        onClick={() =>
                          change("/comments/" + r.id + "/vote", "POST", {
                            direction,
                          })
                        }
                      >
                        {direction === "up" ? r.upVote : r.downVote}
                      </IconButton>
                    )}
                  </For>
                  <IconButton icon="reply" label="Reply"
                    onClick={() => {
                      reset();
                      setReply(r);
                      textarea?.focus();
                    }}
                  >
                    Reply
                  </IconButton>
                  <Show when={r.canEdit}>
                    <button
                      onClick={() => {
                        reset();
                        setEdit(r);
                        setDraft(r.text);
                        textarea?.focus();
                      }}
                    >
                      Edit
                    </button>
                  </Show>
                  <Show when={r.canDelete}>
                    <button
                      disabled={busy()}
                      onClick={() => {
                        if (confirm("Delete this reflection?"))
                          void change("/comments/" + r.id, "DELETE");
                      }}
                    >
                      Delete
                    </button>
                  </Show>
                </DiscussionActions>
              </Show>
            </DiscussionEntry>
          )}
        </For>
        </Suspense>
        <Show when={open()}>
        <DiscussionComposer inputRef={el => textarea = el} value={draft()} busy={busy()} disabled={!p.signed}
          label="Your reflection" placeholder={p.label ? "Write a reflection on this passage…" : p.content ? "Write a reflection on this item..." : "Write a reflection on this Hadith..."}
          context={edit() ? "Edit reflection" : reply() ? "Reply to " + reply()?.user?.name : undefined}
          submitLabel={edit() ? "Save changes" : "Post"} cancel={reset} onInput={setDraft}
          onSubmit={() => change("/comments/" + (edit()?.id || p.id), edit() ? "PUT" : "POST", {
            type: p.heading ? "toc" : p.content ? "content" : "hadith",
            text: [!edit() && !reply() && p.citation, draft().trim()].filter(Boolean).join("\n\n"),
            parentId: reply()?.id,
          })} />
        </Show>
        <FeedbackMessage error message={message()} />
      </section>
    </DiscussionDisclosure>
  );
}

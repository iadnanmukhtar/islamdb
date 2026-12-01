import { SignInButton } from "../account/sign-in-button";
import {
  For,
  Show,
  Suspense,
  onMount,
  onCleanup,
  createUniqueId,
  createResource,
  createSignal,
} from "solid-js";
import { json, type Row } from "../../shared/data";
import { Markdown } from "../../shared/text";
import { Icon } from "../../shell/unlocked-shell";

export function ReaderSignInPrompt(p: { close: () => void; reason?: string }) {
  onMount(() => {
    const timeout = setTimeout(p.close, 4500);
    onCleanup(() => clearTimeout(timeout));
  });
  return <p role="status" class="reminder-signin">
    <strong>Sign-in required</strong>
    Please <SignInButton>sign in</SignInButton> {p.reason || "to use this feature."}
    <button aria-label="Dismiss" onClick={p.close}><Icon name="x-lg"/></button>
  </p>;
}

export function ReminderDiscussion(p: {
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
      await json(path, method, body);
      if (method !== "DELETE" && !path.endsWith("/vote")) reset();
      await refetch();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      class="reminder-reflection-disclosure" open={p.initiallyOpen}
      id={p.elementId || (p.content ? "content-comments-" + p.id : p.detailPage ? "comments" : "reflection-" + disclosureId)}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary
        aria-disabled={!p.signed}
        onClick={(e) => {
          if (!p.signed) {
            e.preventDefault();
            p.requireSignIn();
          }
        }}
      >
        <strong>{p.label || (p.content ? "Reflect on this item" : "Reflect on this hadith")}</strong>
        <span>
          <Icon name="chat-right-text" /> {p.count}
        </span>
        <Icon name="chevron-down" />
      </summary>
      <section id={p.elementId || p.detailPage || p.content ? undefined : "comments"} class="reminder-reflection-feed">
        <Suspense fallback={<p role="status">Loading reflections…</p>}>
        <Show when={thread()?.error}>
          <p role="alert">
            {thread()?.error} <button onClick={() => refetch()}>Retry</button>
          </p>
        </Show>
        <Show when={thread()?.rows?.length === 0}><p>No reflections yet. Be the first to share.</p></Show>
        <For each={thread()?.rows}>
          {(r) => (
            <article classList={{ "reminder-reflection-reply": !!r.parentId }}>
              <strong>{r.user?.name}</strong>
              <Show
                when={!r.deleted}
                fallback={<p>This reflection was deleted.</p>}
              >
                <Markdown text={r.text} />
              </Show>
              <Show when={!r.deleted && p.signed}>
                <div class="reminder-reflection-actions">
                  <For each={["up", "down"]}>
                    {(direction) => (
                      <button
                        aria-pressed={r.userVote === direction}
                        aria-label={"Vote " + direction}
                        disabled={busy()}
                        onClick={() =>
                          change("/comments/" + r.id + "/vote", "POST", {
                            direction,
                          })
                        }
                      >
                        <Icon name={"hand-thumbs-" + direction + (r.userVote === direction ? "-fill" : "")} />{" "}
                        {direction === "up" ? r.upVote : r.downVote}
                      </button>
                    )}
                  </For>
                  <button
                    onClick={() => {
                      reset();
                      setReply(r);
                    }}
                  >
                    <Icon name="reply" /> Reply
                  </button>
                  <Show when={r.canEdit}>
                    <button
                      onClick={() => {
                        reset();
                        setEdit(r);
                        setDraft(r.text);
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
                </div>
              </Show>
            </article>
          )}
        </For>
        </Suspense>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!p.signed) return p.requireSignIn();
            if (draft().trim())
              void change(
                "/comments/" + (edit()?.id || p.id),
                edit() ? "PUT" : "POST",
                { type: p.heading ? "toc" : p.content ? "content" : "hadith", text: [!edit() && !reply() && p.citation, draft().trim()].filter(Boolean).join("\n\n"), parentId: reply()?.id },
              );
          }}
        >
          <Icon name="person-circle" />
          <div>
            <Show when={reply() || edit()}>
              <small>
                {edit() ? "Edit reflection" : "Reply to " + reply()?.user?.name}{" "}
                <button type="button" onClick={reset}>
                  Cancel
                </button>
              </small>
            </Show>
            <textarea disabled={!p.signed}
              class="form-control"
              rows="3"
              maxlength="10000"
              required
              aria-label="Your reflection"
              placeholder={p.label ? "Write a reflection on this passage…" : p.content ? "Write a reflection on this item..." : "Write a reflection on this Hadith..."}
              value={draft()}
              onInput={(e) => setDraft(e.currentTarget.value)}
            />
            <button
              class="btn btn-primary btn-sm"
              disabled={!p.signed || !draft().trim() || busy()}
            >
              Post
            </button>
          </div>
        </form>
        <Show when={message()}>
          <p role="alert">{message()}</p>
        </Show>
      </section>
    </details>
  );
}

export function ReminderNote(p: {
  id: number;
  reference: string;
  source?: {key: string; url: string};
  close: () => void;
}) {
  let dialog!: HTMLDialogElement;
  onMount(() => dialog.showModal());
  const [note] = createResource(
    () => p.id,
    async (id) => {
      try {
        return {
          value: (await json("/study/notes?source=" + (p.source?.key || "item:" + id))).note || {
            source_key: p.source?.key || "item:" + id,
            source_title: p.reference,
            source_url: p.source?.url || "/" + p.reference,
            version: 0,
          },
        };
      } catch {
        return { error: "The note could not load." };
      }
    },
  );
  const [draft, setDraft] = createSignal<string>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  async function save() {
    if (!note()?.value || busy()) return;
    setBusy(true);
    try {
      await json("/study/notes", "PUT", {
        ...note()!.value,
        markdown: draft(),
      });
      dialog.close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      class="ui-dialog"
      aria-label="Personal note"
      onClose={p.close}
    >
      <div class="ui-dialog-heading">
        <h2>Personal note</h2>
        <button aria-label="Close" onClick={() => dialog.close()}>
          <Icon name="x-lg" />
        </button>
      </div>
      <p>{p.reference}</p>
      <Suspense fallback={<p role="status">Loading note…</p>}>
        <Show when={note()?.value}>
          <textarea
            class="form-control"
            aria-label="Note"
            value={draft() ?? note()?.value.markdown ?? ""}
            onInput={(e) => setDraft(e.currentTarget.value)}
          />
          <button
            class="btn btn-primary mt-2"
            disabled={busy() || draft() === undefined}
            onClick={save}
          >
            Save
          </button>
        </Show>
        <Show when={error() || note()?.error}>
          <p role="alert">{error() || note()?.error}</p>
        </Show>
      </Suspense>
    </dialog>
  );
}

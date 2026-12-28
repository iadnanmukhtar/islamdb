import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, Show, Suspense } from "solid-js";
import { ActivityTime } from "../../shared/activity-time";
import { auth, json, type Row } from "../../shared/data";
import { FeedbackMessage } from "../../shared/feedback-message";
import { Icon } from "../../shared/icon";
import { IconButton } from "../../shared/icon-button";
import { OverflowMenu } from "../../shared/overflow-menu";
import { readerHref } from "../../shared/reader-link";
import { promptGoogleSignIn, signedInUser, signInRequested } from "../account/google-sign-in";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";
import { Avatar, CommunityComposeLink } from "../community/wall-controls";
import { WallComposer } from "../community/wall-composer";
import { DiscussionComposer, DiscussionEntry, orderedReplies } from "../discussion/discussion";
import { ShareOptions } from "../hadith/share-options";
import { conversationActions, homeConversation, plainReply, type Conversation } from "./home-conversation";

export default function HomeCommunity(p: { quran: boolean }) {
  const [composer, setComposer] = createSignal(false);
  const [resume, setResume] = createSignal(false);
  const [saved, setSaved] = createSignal<Row>();
  let draft: Row | undefined;
  const initialUid = auth()?.uid;
  const initialAccount = initialUid ? json("/community/me").catch(() => null) : undefined;
  const [account] = createResource(() => signedInUser()?.uid, uid =>
    uid === initialUid ? initialAccount : json("/community/me").catch(() => null));
  const author = () => signedInUser() && (account.state === "ready" && account()?.author || signedInUser());
  // Keep an open discussion and its draft attached to the same source during login.
  const [topic, { refetch }] = createResource(() =>
    homeConversation(p.quran, initialAccount).catch(() => null));
  function signIn(value: Row) {
    draft = value;
    setComposer(false);
    promptGoogleSignIn();
    setResume(true);
  }
  createEffect(() => {
    if (resume() && !signInRequested()) {
      setResume(false);
      setComposer(true);
    }
  });
  return <section class="home-community" aria-label="Community">
    <header>
      <h2 class="ux-page-title">Community</h2>
      <a href={readerHref("/community")}>View all <Icon name="arrow-right" /></a>
    </header>
    <CommunityComposeLink author={author()} open={() => setComposer(true)} />
    <Show when={saved()}>{post => <p role="status">
      {post().status === "published" ? "Your post is published." : post().status === "pending" ? "Submitted for review." : "Draft saved."}{" "}
      <a href={readerHref(post().status === "published" && post().url || "/community/mine")}>View post</a>
    </p>}</Show>
    <Suspense fallback={<p role="status">Loading discussion…</p>}>
      <Show when={topic()} keyed fallback={<FeedbackMessage message="Discussion unavailable." retry={() => void refetch()} />}>
        {item => <HomeThread topic={item} />}
      </Show>
    </Suspense>
    <Show when={composer()}>
      <WallComposer author={author()} draft={draft} signInToPost={signedInUser() ? undefined : signIn}
        close={value => { draft = value; setComposer(false); }}
        saved={post => { draft = undefined; setComposer(false); setSaved(post); }}
        deleted={() => setComposer(false)} />
    </Show>
  </section>;
}

function ThreadAvatar(p: { author: Row }) {
  const initials = () => String(p.author?.name || "").trim().split(/\s+/).slice(0, 2)
    .map(part => Array.from(part)[0]).join("").toUpperCase();
  return <Show when={initials() && !p.author?.photo && !p.author?.avatarFallback} fallback={<Avatar author={p.author} />}>
    <span class="community-avatar home-initials" aria-hidden="true">{initials()}</span>
  </Show>;
}

function HomeThread(p: { topic: Conversation }) {
  const { post, source, text, path } = p.topic;
  const api = conversationActions(p.topic);
  const [rows, setRows] = createSignal<Row[]>([]);
  const [more, setMore] = createSignal(0);
  const [expanded, setExpanded] = createSignal(false);
  const [replying, setReplying] = createSignal(false);
  const [draft, setDraft] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [sharing, setSharing] = createSignal(false);
  const [prompt, setPrompt] = createSignal(false);
  const [error, setError] = createSignal("");
  const [readError, setReadError] = createSignal("");
  const [likes, setLikes] = createSignal({ liked: false, likes: 0 });
  const [count, setCount] = createSignal(Number(post?.commentCount || 0));
  const preview = createMemo(() => rows().find(r => !r.deleted && !r.parentId));
  const [loading, setLoading] = createSignal(false);
  let readVersion = 0;
  async function read(offset = 0) {
    const version = ++readVersion;
    setLoading(true);
    setReadError("");
    try {
      const page = await api.replies(offset);
      if (version !== readVersion) return;
      const items: Row[] = offset ? [...rows(), ...page.items] : page.items;
      setRows(items);
      setMore(page.hasMore ? page.offset : 0);
      if (!page.hasMore) setCount(items.filter(row => !row.deleted).length);
    } catch {
      if (version === readVersion) setReadError("Replies could not load.");
    } finally {
      if (version === readVersion) setLoading(false);
    }
  }
  const [loadingLikes, setLoadingLikes] = createSignal(true);
  const originalUser = auth()?.uid;
  createEffect(on(() => signedInUser()?.uid, uid => {
    let active = true;
    onCleanup(() => { active = false; });
    setLoadingLikes(true);
    void api.likes(!!uid && uid !== originalUser)
      .then(state => { if (active) setLikes(state); })
      .catch(() => { if (active) setLikes({ liked: false, likes: Number(post?.likeCount || 0) }); })
      .finally(() => { if (active) setLoadingLikes(false); });
  }));
  void read();
  async function change(action: "like" | "reply") {
    if (!signedInUser()) return setPrompt(true);
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      if (action === "reply") {
        await api.reply(draft().trim());
        setDraft("");
        setCount(n => n + 1);
        setExpanded(true);
        setReplying(false);
        await read();
      } else setLikes(await api.like(likes().liked));
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }
  const title = post?.shareTitle || source?.label || "Community post";
  return <article class="home-thread">
    <header>
      <Show when={post} fallback={<><Icon name="chat-left-text" /><strong>Today’s question</strong></>}>
        <ThreadAvatar author={post?.author} />
        <strong dir="auto">{post?.author.name}</strong>
        <ActivityTime timestamp={post?.activityAt} class="discussion-time" />
      </Show>
      <OverflowMenu label="More actions">
        <a href={readerHref(path)}>{post ? "Open discussion" : "Open source"}</a>
        <button onClick={() => setSharing(true)}>Share</button>
      </OverflowMenu>
    </header>
    <a class="home-question" href={readerHref(path)} dir="auto">{text}</a>
    <Show when={source}>{citation =>
      <a class="home-source" href={readerHref(citation().path)}>
        <span lang="ar" dir="rtl">{citation().arabic}</span>
        <span><Icon name="book" /> {citation().label} <Icon name="arrow-up-right" /></span>
      </a>
    }</Show>
    <Show when={!expanded() && preview()}>{row =>
      <button class="home-reply-preview" onClick={() => setExpanded(true)}>
        <ThreadAvatar author={row().author} />
        <span dir="auto"><strong>{row().author?.name}</strong> {plainReply(row())}</span>
      </button>
    }</Show>
    <div class="home-thread-actions">
      <IconButton icon={likes().liked ? "heart-fill" : "heart"} label={post ? "Like" : "Like source"}
        aria-pressed={likes().liked} count={likes().likes} hideZero disabled={busy() || loadingLikes()} onClick={() => void change("like")} />
      <button aria-expanded={expanded()} onClick={() => setExpanded(!expanded())}>
        <Icon name="chat-right-text" /> {count() ? count() + (count() === 1 ? " reply" : " replies") : "Replies"}
      </button>
      <IconButton label="Share" icon="share" onClick={() => setSharing(true)} />
      <button aria-expanded={replying()} onClick={() => setReplying(!replying())}><Icon name="reply" /> Reply</button>
    </div>
    <Show when={prompt()}><ReaderSignInPrompt close={() => setPrompt(false)} reason="to participate in Community." /></Show>
    <FeedbackMessage error message={error()} />
    <FeedbackMessage error message={readError()} retry={() => void read()} />
    <Show when={replying()}><div class="home-thread-reply">
      <Show when={signedInUser()} fallback={<div>Join the conversation.
        <button class="ux-primary-action" onClick={promptGoogleSignIn}>Sign in</button></div>}>
        <DiscussionComposer value={draft()} label="Write a reply" placeholder="Write a reply…"
          inputRef={el => el.focus({ preventScroll: true })} busy={busy()} onInput={setDraft} onSubmit={() => void change("reply")} />
      </Show>
    </div></Show>
    <Show when={expanded()}>
      <section aria-label="Replies" class="discussion-feed">
        <Show when={loading()}><p role="status">Loading replies…</p></Show>
        <Show when={!loading() && !rows().length && !readError()}><p>Be the first to reply.</p></Show>
        <For each={orderedReplies(rows())}>{row => <DiscussionEntry author={row.author?.name}
          reply={!!row.parentId} deleted={row.deleted} text={row.text} rendered={row.html}
          postedAt={row.ts || row.activityAt} prefix={"home-reply-" + row.id}>{null}</DiscussionEntry>}</For>
        <Show when={more()}><button class="ux-text-action" disabled={loading()} onClick={() => void read(more())}>Load more replies</button></Show>
      </section>
    </Show>
    <Show when={sharing()}><ShareOptions title={title} text={text} path={post?.shareUrl || path}
      close={() => setSharing(false)} /></Show>
  </article>;
}

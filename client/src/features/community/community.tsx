import { createLocationBookmarks } from "../account/location-bookmark";
import { SignInButton } from "../account/sign-in-button";
import { Icon } from "../../shell/unlocked-shell";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { For, Show, onMount, createResource, createSignal } from "solid-js";
import { Navigate, useLocation, useNavigate } from "@solidjs/router";
import { Meta, Title } from "@solidjs/meta";
import { HttpStatusCode } from "@solidjs/start";
import { auth, json, load, type Row } from "../../shared/data";
import { html, isCitation, citationUrl, Markdown } from "../../shared/text";
function Writer() {
  const loc = useLocation(),
    go = useNavigate();
  const [post, setPost] = createSignal<Row>({
      kind: "article",
      title: "",
      markdown: "",
      tags: "",
      subtitle: "",
    }),
    [ref, setRef] = createSignal(""),
    [status, setStatus] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  const edit = new URLSearchParams(loc.search).get("edit");
  function field(k: string, v: string) {
    setPost({ ...post(), [k]: v });
  }
  onMount(async () => {
    const params = new URLSearchParams(loc.search),
      image = params.get("image"),
      ref = params.get("ref");
    const source = params.get("source");
    if (!edit && source && /^\/(?:[a-z0-9-]+:[\w.-]+|sharh\/[a-z0-9-]+\/[a-z0-9-]+:[\w.-]+#note-sharh-\d+)$/.test(source)) {
      setPost({ ...post(), kind: "note", markdown: "[" + source.slice(1) + "](" + source + ")" });
    }
    if (
      !edit &&
      image &&
      /^\/community\/media\/[0-9a-f]{32}$/.test(image) &&
      ref &&
      isCitation(ref)
    ) {
      setPost({
        ...post(),
        kind: "note",
        markdown:
          "![" + ref + "](" + image + ")\n\n[" + ref + "](/" + ref + ")",
      });
    }
    if (edit)
      try {
        setPost(
          (
            await json(
              "/community/posts/" + encodeURIComponent(edit) + "?edit=1",
            )
          ).post,
        );
      } catch (e: any) {
        setStatus(e.message);
      }
  });
  async function save(action: string) {
    setBusy(true);
    try {
      const p = post();
      const { post: saved } = await json(
        "/community/posts" + (p.id ? "/" + p.id : ""),
        p.id ? "PUT" : "POST",
        { ...p, action },
      );
      setPost({ ...p, ...saved });
      setStatus(
        saved.status === "pending"
          ? "Submitted for moderation."
          : action === "unpublish"
            ? "Publication withdrawn."
            : action === "draft"
              ? "Draft saved."
              : "Published.",
      );
      if (action === "publish" && saved.status === "published" && saved.url)
        go(saved.url);
    } catch (e: any) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File, cover = false) {
    if (busy()) return;
    setBusy(true);
    setStatus("");
    try {
      const user = auth();
      if (!user) throw Error("Sign in to upload an image.");
      const res = await fetch("/api/v1/community/media", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + user.token,
          "Content-Type": file.type || "application/octet-stream",
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || "Upload failed.");
      if (cover) field("coverUrl", data.url);
      else
        field("markdown", post().markdown + "\n\n![Image](" + data.url + ")\n");
      setStatus(cover ? "Cover selected." : "Image inserted.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function embed() {
    try {
      if (!isCitation(ref())) throw Error("Enter a corpus reference.");
      const url = citationUrl(ref());
      const data = await load("/pages" + url);
      const row = data.item || data.items?.[0];
      if (!row) throw Error("Passage unavailable.");
      field(
        "markdown",
        post().markdown +
          "\n\n> " +
          [row.body || row.text, row.body_en || row.text_en]
            .filter(Boolean)
            .join("\n> \n> ") +
          "\n\n[" +
          ref() +
          "](" +
          url +
          ")\n",
      );
    } catch (e: any) {
      setStatus(e.message);
    }
  }
  return (
    <section class="ui-narrow-page">
      <h1>Write</h1>
      <label>
        Format
        <select
          value={post().kind}
          disabled={!!post().id}
          onChange={(e) => field("kind", e.currentTarget.value)}
        >
          <option value="article">Article</option>
          <option value="note">Post</option>
        </select>
      </label>
      <label>
        Title
        <input
          value={post().title}
          onInput={(e) => field("title", e.currentTarget.value)}
        />
      </label>
      <label>
        Subtitle
        <input
          value={post().subtitle || ""}
          onInput={(e) => field("subtitle", e.currentTarget.value)}
        />
      </label>
      <label>
        Markdown
        <textarea
          onPaste={(e) => {
            const file = Array.from(e.clipboardData?.files || []).find((f) =>
              f.type.startsWith("image/"),
            );
            if (file) {
              e.preventDefault();
              void upload(file);
            }
          }}
          rows="12"
          value={post().markdown}
          onInput={(e) => field("markdown", e.currentTarget.value)}
        />
      </label>
      <label>
        Tags
        <input
          value={post().tags}
          onInput={(e) => field("tags", e.currentTarget.value)}
        />
      </label>
      <div class="ui-toolbar d-flex flex-wrap align-items-center">
        <input
          aria-label="Citation"
          placeholder="quran:2:255"
          value={ref()}
          onInput={(e) => setRef(e.currentTarget.value)}
        />
        <button onClick={embed}>Insert passage</button>
      </div>
      <label>
        Insert image{" "}
        <input
          type="file"
          accept="image/*"
          disabled={busy()}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f) void upload(f);
            e.currentTarget.value = "";
          }}
        />
      </label>
      <Show when={post().kind === "article"}>
        <label>
          Article cover{" "}
          <input
            type="file"
            accept="image/*"
            disabled={busy()}
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f) void upload(f, true);
              e.currentTarget.value = "";
            }}
          />
        </label>
        <Show when={post().coverUrl}>
          <button onClick={() => field("coverUrl", "")}>Remove cover</button>
        </Show>
      </Show>
      <details>
        <summary class="ui-disclosure-summary">Preview</summary>
        <Markdown text={post().markdown} />
      </details>
      <div class="ui-toolbar d-flex flex-wrap align-items-center">
        <button disabled={busy()} onClick={() => save("draft")}>
          Save draft
        </button>
        <button disabled={busy()} onClick={() => save("publish")}>
          Publish
        </button>
        <Show when={post().status === "published"}>
          <button disabled={busy()} onClick={() => save("unpublish")}>
            Withdraw publication
          </button>
        </Show>
      </div>
      <p role="status">{status()}</p>
    </section>
  );
}
function Discussion(p: { id: string }) {
  const [comments, { refetch }] = createResource(
    () => p.id,
    async (id) =>
      (await json("/community/posts/" + id + "/comments")).comments as Row[],
  );
  const [parent, setParent] = createSignal<Row>(),
    [body, setBody] = createSignal(""),
    [error, setError] = createSignal("");
  async function reply() {
    try {
      await json("/community/posts/" + p.id + "/comments", "POST", {
        markdown: body(),
        parentId: parent()?.id,
      });
      setBody("");
      setParent(undefined);
      await refetch();
    } catch (e: any) {
      setError(e.message);
    }
  }
  function thread(id: any): any {
    return (
      <For each={(comments() || []).filter((c) => (c.parentId || null) == id)}>
        {(c) => (
          <section class="community-reply">
            <b>{c.author?.name}</b>
            <div innerHTML={html(c.html || "")} />
            <div class="reading-action-bar"><button onClick={() => setParent(c)}><Icon name="reply" /> Reply</button></div>
            {thread(c.id)}
          </section>
        )}
      </For>
    );
  }
  return (
    <section>
      <h2>Discussion</h2>
      {thread(null)}
      <label>
        {parent() ? "Reply to " + parent()?.author.name : "Add a comment"}
        <textarea
          rows="3"
          value={body()}
          onInput={(e) => setBody(e.currentTarget.value)}
        />
      </label>
      <button disabled={!body().trim()} onClick={reply}>
        Post comment
      </button>{" "}
      <Show when={parent()}>
        <button onClick={() => setParent(undefined)}>Cancel reply</button>
      </Show>
      <p>{error()}</p>
    </section>
  );
}
function ProfileActions(p: { handle: string }) {
  const url = () => "/community/authors/" + encodeURIComponent(p.handle);
  const [r, { refetch }] = createResource(
    url,
    async (u) => await json(u + "/relationship").catch(() => ({})),
  );
  const [msg, setMsg] = createSignal("");
  async function update(following: boolean, email: boolean) {
    try {
      await json(url() + "/follow", "PUT", { following, email });
      await refetch();
    } catch (e: any) {
      setMsg(e.message);
    }
  }
  return (
    <div class="reading-action-bar">
      <button aria-pressed={!!r()?.following} onClick={() => update(!r()?.following, false)}>
        <Icon name={r()?.following ? "person-check-fill" : "person-plus"} />
        {r()?.following ? "Unfollow" : "Follow"}
      </button>
      <button aria-pressed={!!r()?.email} onClick={() => update(true, !r()?.email)}>
        <Icon name={r()?.email ? "envelope-fill" : "envelope"} />
        {r()?.email ? "Disable email updates" : "Subscribe by email"}
      </button>
      <span>{msg()}</span>
    </div>
  );
}
export default function Community() {
  const loc = useLocation(),
    [ready, setReady] = createSignal(false);
  onMount(() => setReady(!!auth()));
  const profile = () => /^\/community\/@[^/]+$/.test(loc.pathname),
    write = () => loc.pathname === "/community/write";
  const [res, { refetch }] = createResource(
    () => (write() ? false : loc.pathname + loc.search + "|" + ready()),
    async () => {
      try {
        const data = await load("/pages" + loc.pathname + loc.search);
        if (profile())
          data.feed = await json(
            "/community/feed?author=" +
              encodeURIComponent(data.handle) +
              "&" +
              loc.search.slice(1),
          );
        return { data, status: 200, error: "" };
      } catch (e: any) {
        return { data: {} as Row, status: e.status || 503, error: e.message };
      }
    },
  );
  const feedPage = () =>
    ["/community", "/community/following", "/community/mine"].includes(
      loc.pathname,
    );
  const [authorSearch, setAuthorSearch] = createSignal("");
  const [authors] = createResource(
    () => feedPage() && (authorSearch().trim() || " "),
    async (term) =>
      term.trim()
        ? (await json("/community/authors?q=" + encodeURIComponent(term)))
            .authors
        : (await json("/community/contributors")).contributors,
  );
  const navigate = useNavigate();
  const d = () => res()?.data || {},
    list = () => d().feed?.items || d().items || [],
    title = () =>
      d().title ||
      d().publicName ||
      d().name ||
      (loc.pathname === "/community/mine"
        ? "My Profile"
        : loc.pathname === "/community/following"
          ? "Following"
          : profile()
            ? "Profile"
            : loc.pathname.startsWith("/blog")
              ? "Articles"
              : "Community");
  const PostBookmark = createLocationBookmarks(() => true);
  const isArticle = () => d().kind === "article" || loc.pathname.startsWith("/blog/");
  const [moderating, setModerating] = createSignal(false),
    [moderationMessage, setModerationMessage] = createSignal("");
  async function moderate(
    id: number,
    action: string,
    version?: number,
    commentId?: number,
  ) {
    if (moderating()) return;
    setModerating(true);
    try {
      await json("/community/posts/" + id + "/moderation", "POST", {
        action,
        version,
        commentId,
      });
      await refetch();
      setModerationMessage("Saved.");
    } catch (e) {
      setModerationMessage((e as Error).message);
    } finally {
      setModerating(false);
    }
  }
  function more() {
    const q = new URLSearchParams(loc.search);
    const feed = d().feed || d();
    q.set(
      "offset",
      String(feed.nextOffset ?? Number(q.get("offset") || 0) + 20),
    );
    if (feed.cursor) q.set("cursor", feed.cursor);
    return loc.pathname + "?" + q;
  }
  return (
    <Show when={!write()} fallback={<Writer />}>
      <main class="community-page" classList={{ "community-feed": feedPage(), row: feedPage(), "g-0": feedPage() }}>
        <section class="community-content" classList={{"col-lg": feedPage()}}>
          <Title>{title()} · IslamDB</Title>
          <Meta property="og:title" content={title()} />
          <Show when={d().redirect}>{(url) => <Navigate href={url()} />}</Show>
          <h1>
            {loc.pathname === "/community/moderation"
              ? "Community moderation"
              : title()}
          </h1>
          <Show
            when={loc.pathname === "/community/moderation" && !d().redirect}
          >
            <Show when={d().signedOut}>
              <SignInButton>Sign in to open moderation.</SignInButton>
            </Show>
            <For each={d().pending}>
              {(r) => (
                <article>
                  <a href={r.url}>{r.title || r.excerpt}</a>
                  <button
                    disabled={moderating()}
                    onClick={() => moderate(r.id, "approve", r.version)}
                  >
                    Approve
                  </button>
                  <button
                    disabled={moderating()}
                    onClick={() => moderate(r.id, "hide", r.version)}
                  >
                    Hide
                  </button>
                </article>
              )}
            </For>
            <For each={d().reports}>
              {(r) => (
                <article>
                  <p>{r.title}</p>
                  <p>{r.reason}</p>
                  <button
                    disabled={moderating()}
                    onClick={() =>
                      moderate(r.post_id, "resolve", undefined, r.comment_id)
                    }
                  >
                    Resolve report
                  </button>
                </article>
              )}
            </For>
            <p role="status">{moderationMessage()}</p>
          </Show>
          <Show when={feedPage()}>
            <p>Posts, articles, and discussions from the community.</p>
            <a class="community-compose-link" href="/community/write">
              <Icon name="person-circle" /> What's on your mind?
            </a>
            <div class="community-activity-bar">
              <strong>In the community</strong>
              <select
                aria-label="Activity"
                value={
                  new URLSearchParams(loc.search).get("filter") ||
                  new URLSearchParams(loc.search).get("kind") ||
                  "all"
                }
                onChange={(e) =>
                  navigate(loc.pathname + "?filter=" + e.currentTarget.value)
                }
              >
                <For each={["all", "article", "note", "comment", "like"]}>
                  {(v) => (
                    <option value={v}>
                      {v === "all" ? "All activity" : v}
                    </option>
                  )}
                </For>
              </select>
            </div>
          </Show>
          <Show when={res()?.error}>
            <HttpStatusCode
              code={
                res()!.status === 401 && !ready() && (feedPage() || profile())
                  ? 200
                  : res()!.status
              }
            />
            <p>
              {res()?.error} <SignInButton>Account</SignInButton>
            </p>
          </Show>
          <Show when={profile() && d().handle}>
            <p>{d().bio}</p>
            <Show when={d().federatedAddress}>
              <p>Follow from the fediverse: {d().federatedAddress}</p>
            </Show>
            <ProfileActions handle={d().handle} />
          </Show>
          <Show when={d().author}>
            <a href={"/community/@" + d().author.handle}>{d().author.name}</a>
          </Show>
          <Show when={d().canEdit}>
            <p>
              <a href={"/community/write?edit=" + d().id}>Edit post</a>
            </p>
          </Show>
          <p>{d().subtitle}</p>
          <Show when={d().html}>
            <div class="prose" innerHTML={html(d().html)} />
            <Show when={d().id}><PostBookmark label={isArticle() ? "Bookmark this article" : "Bookmark this post"}
              location={{key:"community:" + d().id, metadata:{
                type:isArticle() ? "article" : "post", title:d().title || d().shareTitle || d().excerpt || "Community post",
                url:d().url || loc.pathname, ref:d().author?.name,
              }}} /></Show>
            <Discussion id={d().id} />
          </Show>
          <For each={list()}>
            {(r) => (
              <article>
                <small>
                  {r.author?.name}　{r.kind}　{r.category}
                </small>
                <Show when={r.coverUrl}>
                  <a href={r.url}>
                    <img
                      class="community-feed-cover"
                      src={r.coverUrl.replace(
                        /^\/community\/media\//,
                        "/api/v1/community/media/",
                      )}
                      alt=""
                    />
                  </a>
                </Show>
                <h2>
                  <a href={r.url || r.hadithUrl}>
                    {r.title || r.shareTitle || r.hadithTitle || "Post"}
                  </a>{" "}
                  <Show when={r.hadithUrl}><HadithDetailLink href={r.hadithUrl} /></Show>
                </h2>
                <Show when={r.author}>
                  <a href={"/community/@" + r.author.handle}>{r.author.name}</a>
                </Show>
                <p>{r.excerpt || r.subtitle}</p>
              </article>
            )}
          </For>
          <Show
            when={d().nextOffset != null || d().hasMore || d().feed?.hasMore}
          >
            <a href={more()}>More posts <Icon name="arrow-right" /></a>
          </Show>
        </section>
        <Show when={feedPage()}>
          <aside class="community-contributors col-lg-3">
            <label class="community-contributor-search">
              <Icon name="search" />
              <input
              aria-label="Search contributors"
              placeholder="Search Contributors"
              onChange={(e) => setAuthorSearch(e.currentTarget.value)}
              />
            </label>
            <h2>Top contributors</h2>
            <p>Public posts, reflections, and comments</p>
            <For each={authors()}>
              {(r) => (
                <div>
                  <a href={"/community/@" + r.handle}>{r.name}</a>
                  <small>{r.contributions} contributions</small>
                </div>
              )}
            </For>
            <a href="/notebook">My Notebook</a>
          </aside>
        </Show>
      </main>
    </Show>
  );
}

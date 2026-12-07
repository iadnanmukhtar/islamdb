import { readerApiPath } from "../../shared/reader-api-path";
import { writePublishedContent } from "../admin/published-content-write";
import { onSessionReady } from "../account/google-sign-in";
import { PageMetadata } from "../../shared/page-metadata";
import { CommunityReading } from "./community-reading";
import { CommunityWall } from "./community-wall";
import { SignInButton } from "../account/sign-in-button";
import { Icon } from "../../shared/icon";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { For, Show, createResource, createSignal } from "solid-js";
import { Navigate, useLocation, useNavigate } from "@solidjs/router";

import { HttpStatusCode } from "@solidjs/start";
import { auth, json, load, type Row } from "../../shared/data";
import { Writer } from "./community-writer";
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
  const loc = useLocation();
  return <Show when={["/community", "/community/mine", "/community/following", "/blog"].includes(loc.pathname.replace(/\/$/, ""))} fallback={<CommunityDetail />}>
    <CommunityWall />
  </Show>;
}

function CommunityDetail() {
  const loc = useLocation(),
    [ready, setReady] = createSignal(false);
  onSessionReady(() => setReady(!!auth()));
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
  const d = () => res()?.data || {},
    list = () => d().feed?.items || d().items || [],
    title = () =>
      d().title ||
      d().publicName ||
      d().name ||
      (loc.pathname === "/community/mine"
        ? "My profile"
        : loc.pathname === "/community/following"
          ? "Following"
          : profile()
            ? "Profile"
            : loc.pathname.startsWith("/blog")
              ? "Articles"
              : "Community");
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
      await writePublishedContent("Moderation", "/community/posts/" + id + "/moderation", "POST", {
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
      <Show when={d().id && d().kind && d()} keyed fallback={<main class="community-page">
        <section class="community-content">
          <Show when={res()?.status === 200 && !d().redirect}><PageMetadata title={title()} description={d().bio || "Reader posts, articles, and conversations about Quran and hadith."}
            robots="noindex,follow" /></Show>
          <Show when={d().redirect}>{(url) => <Navigate href={url() + loc.search + loc.hash} />}</Show>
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
          <Show when={res()?.error}>
            <HttpStatusCode
              code={
                res()!.status === 401 && !ready() && profile()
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
            <ProfileActions handle={d().handle} />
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
                        readerApiPath("/community/media/"),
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
      </main>}>{post => <CommunityReading post={post} signed={ready()}/>}</Show>
    </Show>
  );
}

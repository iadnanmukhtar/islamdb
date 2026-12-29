import { BrowserTitle } from "../../shared/browser-title";
import { readerHref } from "../../shared/reader-link";
import { NotFound } from "../../shared/not-found";
import { communityMediaUrl } from "../../shared/api-path";
import { writePublishedContent } from "../admin/published-content-write";
import { onSessionReady } from "../account/google-sign-in";
import { PageMetadata } from "../../shared/page-metadata";
import { CommunityReading } from "./community-reading";
import { CommunityWall } from "./community-wall";
import { SignInButton } from "../account/sign-in-button";
import { Icon } from "../../shared/icon";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { For, Show, createResource, createSignal } from "solid-js";
import { Navigate, useLocation } from "@solidjs/router";

import { HttpStatusCode } from "@solidjs/start";
import { auth, load, type Row } from "../../shared/data";
import { Writer } from "./community-writer";
export default function Community() {
  const loc = useLocation();
  const memberHandle = () => loc.pathname.match(/^\/community\/@([^/]+)\/?$/)?.[1];
  const wall = () => ["/community", "/community/mine", "/community/following", "/blog"].includes(loc.pathname.replace(/\/$/, ""));
  return (
    <Show when={memberHandle()} keyed fallback={<Show when={wall()} fallback={<CommunityDetail />}><CommunityWall /></Show>}>
      {handle => <CommunityWall memberHandle={handle} />}
    </Show>
  );
}

function CommunityDetail() {
  const loc = useLocation(),
    [ready, setReady] = createSignal(false);
  onSessionReady(() => setReady(!!auth()));
  const moderation = () => loc.pathname.replace(/\/$/, "") === "/community/moderation";
  const write = () => loc.pathname === "/community/write";
  const [res, { refetch }] = createResource(
    () => (write() ? false : loc.pathname + loc.search + "|" + ready()),
    async () => {
      try {
        const data = await load("/pages" + loc.pathname + loc.search);
        return { data, status: 200, error: "" };
      } catch (e: any) {
        if (moderation() && e.status === 401)
          return { data: { signedOut: true } as Row, status: 200, error: "" };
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
      (loc.pathname.startsWith("/blog") ? "Articles" : "Community");
  const heading = () => moderation() ? "Community moderation" : title();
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
    <Show when={res()?.status !== 404} fallback={<NotFound/>}><Show when={!write()} fallback={<Writer />}>
      <Show when={d().id && d().kind && d()} keyed fallback={<main class="community-page">
        <section class="community-content">
          <Show when={res()?.status === 200 && !d().redirect}><PageMetadata browserTitle={heading()} title={title()} description={d().bio || "Reader posts, articles, and conversations about Quran and hadith."}
            robots="noindex,follow" /></Show>
          <Show when={d().redirect}>{(url) => <Navigate href={url() + loc.search + loc.hash} />}</Show>
          <h1>{heading()}</h1>
          <Show
            when={moderation() && !d().redirect}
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
            <p>
              <BrowserTitle value={[heading(), "Unavailable"]} />
              <HttpStatusCode code={res()!.status} />{res()?.error} <SignInButton>Account</SignInButton>
            </p>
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
                      src={communityMediaUrl(r.coverUrl)}
                      alt=""
                    />
                  </a>
                </Show>
                <h2>
                  <a href={readerHref(r.url || r.hadithUrl)}>
                    {r.title || r.shareTitle || r.hadithTitle || "Post"}
                  </a>{" "}
                  <Show when={r.hadithUrl}><HadithDetailLink href={readerHref(r.hadithUrl)} /></Show>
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
      </main>}>{post => <CommunityReading post={post} signed={ready()}/>}</Show></Show>
    </Show>
  );
}

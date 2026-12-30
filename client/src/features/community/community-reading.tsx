import { Portal } from "solid-js/web";
import { DialogHeading } from "../../shared/dialog-heading";
import { dismissDialogBackdrop } from "../reader/dialog-events";
import { linkPreviews } from "./link-previews";
import { OverflowMenu } from "../../shared/overflow-menu";
import { PageMetadata, latestRevision, PageUpdated, renderedText } from "../../shared/page-metadata";
import { FormattedBody } from "../../shared/formatted-body";
import { DiscussionDisclosure } from "../discussion/discussion";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";
import { HomeArticleLink } from "../library/home-article-link";
import {
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";

import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { createLocationBookmarks } from "../account/location-bookmark";
import { ShareOptions } from "../hadith/share-options";
import { printReading } from "../reader/print-reading";
import { Contributors } from "./community-wall";
import { Avatar, FollowButton, mediaUrl, WallDialog } from "./wall-controls";
import { CommunityImage } from "./wall-media";
import { wallTags } from "./wall-tags";
import { WallDiscussion } from "./wall-discussion";
import { WallReactionsProvider, WallReactionButtons } from "./wall-reactions";

function ArticleLinks(p: { title: string; articles?: Row[] }) {
  return (
    <Show when={p.articles?.length}>
      <section class="community-reading-links">
        <h2 class="ux-rail-title">{p.title}</h2>
        <nav class="home-articles-list" aria-label={p.title}>
          <For each={p.articles}>
            {(item) => <HomeArticleLink article={item} />}
          </For>
        </nav>
      </section>
    </Show>
  );
}

export function CommunityReading(p: { post: Row; signed: boolean }) {
  const r = p.post,
    article = r.kind === "article",
    author = r.author || {};
  const Bookmark = createLocationBookmarks(() => true);
  const [me, { refetch }] = createResource(
    () => p.signed,
    () => json("/community/me").catch(() => null),
  );
  const [profile] = createResource(
    () => p.signed && author.handle,
    async (handle) =>
      (
        await json("/community/authors/" + encodeURIComponent(handle)).catch(
          () => ({}),
        )
      ).author,
  );
  const [image, setImage] = createSignal("");
  function authorPhoto() {
    const src = mediaUrl(author.photo || author.avatarFallback);
    return (
      <Show when={src} fallback={<Avatar author={author} />}>
        {(url) => (
          <button
            class="community-reading-photo"
            aria-label="View profile image"
            aria-haspopup="dialog"
            onClick={() => setImage(url())}
          >
            <Avatar author={author} />
          </button>
        )}
      </Show>
    );
  }
  const own = () => !!author.handle && author.handle === me()?.author?.handle;
  const follow = () => (
    <Show when={author.handle && !own()}>
      <FollowButton
        author={author}
        following={me()?.subscriptions?.some(
          (a: Row) => a.handle === author.handle,
        )}
        changed={() => {
          void refetch();
        }}
      />
    </Show>
  );
  const [triggerHost, setTriggerHost] = createSignal<HTMLElement>();
  const [drawerOpen, setDrawerOpen] = createSignal(false);
  let drawer!: HTMLDialogElement;
  let start: Touch | undefined;
  onMount(() => {
    setTriggerHost(document.getElementById("community-author-trigger") ?? undefined);
    const desktop = matchMedia("(min-width: 1366px)");
    const close = () => drawer.close();
    desktop.addEventListener("change", close);
    onCleanup(() => desktop.removeEventListener("change", close));
  });
  function authorDetails() {
    return (
      <>
        <div class="community-author-identity">
          {authorPhoto()}
          <p>
            <a href={"/community/@" + author.handle}><strong>{author.name}</strong></a>{" "}
            <small>@{author.handle}</small>
          </p>
        </div>
        <Show when={profile()?.bio}><p dir="auto">{profile().bio}</p></Show>
        <div class="community-author-actions">
          <a class="btn btn-sm btn-outline-secondary" href={"/community/@" + author.handle}>View profile</a>
          <div class="community-reading-follow">{follow()}</div>
        </div>
        <ArticleLinks title="More by this author" articles={r.authorArticles} />
      </>
    );
  }
  const [share, setShare] = createSignal(false),
    [expanded, setExpanded] = createSignal(false),
    [count, setCount] = createSignal(Number(r.commentCount || 0)),
    [message, setMessage] = createSignal(""),
    [headings, setHeadings] = createSignal<HTMLElement[]>([]),
    [active, setActive] = createSignal("");
  let body!: HTMLDivElement,
    discussion!: HTMLDetailsElement,
    contents: HTMLElement | undefined;
  const tags = wallTags(r.tags);

  const [guestReflection, setGuestReflection] = createSignal(false);
  function openDiscussion() {
    if (!p.signed) {
      setGuestReflection(true);
      discussion.scrollIntoView();
      return;
    }
    discussion.open = true;
    discussion.scrollIntoView();
  }
  onMount(() => {
    const nodes = article
      ? Array.from(
          body.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6"),
        ).filter((n) => n.textContent.trim() && !n.closest(".footnotes,nav"))
      : [];
    nodes.forEach((n, i) => {
      if (n.id && document.getElementById(n.id) === n) return;
      const stem =
        n.textContent
          .trim()
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, "-")
          .replace(/^-|-$/g, "") || "section-" + (i + 1);
      let id = stem,
        seq = 1;
      while (document.getElementById(id)) id = stem + "-" + ++seq;
      n.id = id;
    });
    setHeadings(nodes);
    function sync() {
      const offset = nodes.length
        ? parseFloat(getComputedStyle(nodes[0]).scrollMarginTop)
        : 0;
      const current =
        nodes
          .filter((n) => n.getBoundingClientRect().top <= offset + 2)
          .pop() || nodes[0];
      if (!current || current.id === active()) return;
      setActive(current.id);
      const link = contents?.querySelector("a[aria-current]");
      if (!contents?.clientHeight || !link) return;
      const rail = contents.getBoundingClientRect(),
        item = link.getBoundingClientRect();
      if (item.top < rail.top) contents.scrollTop += item.top - rail.top - 8;
      else if (item.bottom > rail.bottom)
        contents.scrollTop += item.bottom - rail.bottom + 8;
    }
    window.addEventListener("scroll", sync, { passive: true });
    sync();
    onCleanup(() => window.removeEventListener("scroll", sync));
    if (/^#(?:comments|blog-comments|comment-)/.test(location.hash))
      openDiscussion();
    else if (location.hash)
      document
        .getElementById(decodeURIComponent(location.hash.slice(1)))
        ?.scrollIntoView();
  });
  const date = r.publishedAt && new Date(r.publishedAt);
  const dateLabel = date
    ? new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        ...(r.blogCommentSlug && { weekday: "short", year: "numeric" }),
      })
        .format(date)
        .replace(/,/g, "")
    : "";
  const defaultCover = "/static/img/pearls_of_the_deep.jpg";
  const articleCover = r.coverUrl || defaultCover;
  const previewImage = article ? articleCover : r.coverUrl || r.social?.cover;
  const title = r.title || r.shareTitle || "Community post";
  const authorUrl = author.handle ? "/community/@" + encodeURIComponent(author.handle) : undefined;
  const forumPost = !article && !r.blogCommentSlug;
  const images = new Set<string>();
  function addPostImage(src: string) {
    const url = mediaUrl(src);
    if (url && /^(?:https?:\/\/|\/(?!\/))/i.test(url)) images.add(url);
  }
  if (r.coverUrl && r.coverUrl !== defaultCover) addPostImage(r.coverUrl);
  const postText = forumPost ? renderedText(r.html || "", addPostImage) : undefined;
  const published = latestRevision([r.publishedAt]);
  const modified = latestRevision([r.publicUpdatedAt, r.publishedAt]);
  return (
    <WallReactionsProvider>
      <main class="community-wall-page community-reading-page" data-reading-controls={!forumPost ? "" : undefined}>
        <PageMetadata entity={forumPost && !postText && !images.size ? undefined : { "@type": r.blogCommentSlug ? "BlogPosting" : article ? "Article" : "SocialMediaPosting",
          url: r.url, text: postText || undefined,
          image: images.size ? Array.from(images, url => ({ "@type": "ImageObject", url })) : undefined,
          headline: r.title || undefined, author: author.name ? { "@type": "Person", name: author.name,
            url: authorUrl, "@id": authorUrl && authorUrl + "#person" } : undefined,
          datePublished: published, dateModified: modified }}
          browserTitle={[forumPost ? r.title || "Community post" : title, author.name]}
          title={r.blogCommentSlug ? "Pearls | " + title + (author.name ? " — " + author.name : "") : r.social?.title_en || title}
          description={r.blogCommentSlug ? r.subtitle || r.excerpt || title : r.social?.description_en || r.subtitle || r.excerpt || title}
          image={mediaUrl(previewImage)} imageAlt={previewImage ? title : undefined} largeImage={article} article
          published={published} modified={modified}
          robots={r.status && r.status !== "published" ? "noindex,nofollow" : undefined} />
        <aside class="community-reading-author community-wall-rail" aria-label="About the author">
          <h2 class="ux-rail-title">About the author</h2>
          {authorDetails()}
        </aside>
        <Show when={triggerHost()}>
          {(host) => (
            <Portal mount={host()}>
              <button class="community-author-button" aria-label="About the author" aria-haspopup="dialog"
                onClick={() => { setDrawerOpen(true); drawer.showModal(); }}>
                <Avatar author={author} /><span>Author</span><Icon name="chevron-right" />
              </button>
            </Portal>
          )}
        </Show>
        <dialog ref={drawer} class="ui-dialog community-author-drawer" aria-label="About the author"
          onClose={() => setDrawerOpen(false)}
          onClick={(event) => dismissDialogBackdrop(event)}
          onTouchStart={(event) => { start = event.touches.length === 1 ? event.touches[0] : undefined; }}
          onTouchEnd={(event) => {
            const end = event.changedTouches[0];
            if (start && start.clientX - end.clientX > Math.max(60, 2 * Math.abs(start.clientY - end.clientY)))
              drawer.close();
            start = undefined;
          }}>
          <DialogHeading onClose={() => drawer.close()}>About the author</DialogHeading>
          <Show when={drawerOpen()}>{authorDetails()}</Show>
        </dialog>
        <section class="community-wall-main">
          <article>
            <Show
              when={article}
              fallback={
                <header>
                  <div class="community-reading-note-byline">
                    <a href={"/community/@" + author.handle}>
                      <Avatar author={author} /> {author.name}{" "}
                      <small>@{author.handle}</small>
                    </a>{" "}
                    {follow()}
                  </div>
                  <Show when={r.title}>
                    <h1 dir="auto">{r.title}</h1>
                  </Show>
                  <p>
                    Post · Community contribution {date && "· " + dateLabel}
                  </p>
                  <Show when={r.coverUrl}>
                    <CommunityImage
                      src={mediaUrl(r.coverUrl)}
                      alt="Post cover"
                      private={!!r.status && r.status !== "published"}
                    />
                  </Show>
                </header>
              }
            >
              <header class="community-entry-cover community-reading-cover">
                <CommunityImage
                  src={mediaUrl(articleCover)}
                  alt=""
                  private={!!r.status && r.status !== "published"}
                />
                <button
                  class="community-reading-zoom"
                  aria-label="View cover image"
                  onClick={() =>
                    setImage(
                      mediaUrl(articleCover) || "",
                    )
                  }
                />
                <Show when={r.category}>
                  <span class="ux-pill community-reading-category">
                    {r.category}
                  </span>
                </Show>
                <div class="community-cover-byline">
                  {authorPhoto()}
                  <a href={"/community/@" + author.handle}>
                    {author.name}
                    <small>@{author.handle}</small>
                  </a>
                  {follow()}
                </div>
                <h1 dir="auto">{title}</h1>
                <p classList={{ "community-article-excerpt": article }} dir="auto">{r.subtitle}</p>
                <time datetime={r.publishedAt}>{dateLabel}</time>
              </header>
            </Show>
            <FormattedBody ref={el => { body = el; linkPreviews(el); }} rendered={r.html} />
            <div class="community-tags">
              <For each={tags}>
                {(tag) => (
                  <Show
                    when={article && p.signed}
                    fallback={<span class="ux-pill">{tag}</span>}
                  >
                    <a
                      class="ux-pill"
                      href={
                        "/community?filter=article" +
                        (r.category
                          ? "&category=" + encodeURIComponent(r.category)
                          : "") +
                        "&tag=" +
                        encodeURIComponent(tag)
                      }
                    >
                      {tag}
                    </a>
                  </Show>
                )}
              </For>
            </div>
            <div class="reading-action-bar community-entry-actions">
              <Show when={r.likeSource}>
                <WallReactionButtons
                  item={r}
                  reply={openDiscussion}
                  expanded={expanded()}
                />
              </Show>
              <button aria-label="Share" onClick={() => setShare(true)}>
                <Icon name="share" />
              </button>
              <Bookmark
                label={article ? "Bookmark this article" : "Bookmark this post"}
                location={{
                  key: "community:" + r.id,
                  metadata: {
                    type: article ? "article" : "post",
                    title,
                    url: r.url,
                    ref: author.name,
                  },
                }}
              />
              <OverflowMenu label="More actions" toolbar>
                  <button
                    title="Print / Save as PDF"
                    onClick={() => void printReading(body, title)}
                  >
                    <Icon name="printer" />
                    Print
                  </button>
                  <Show when={own() && !r.generatedActivity}>
                    <a
                      href={
                        (article
                          ? "/community/write?post="
                          : "/community/mine?editPost=") + r.id
                      }
                    >
                      <Icon name="pencil"/> {article ? "Edit article" : "Edit post"}
                    </a>
                  </Show>
                  <Show when={r.moderationEnabled}>
                    <button
                      onClick={async () => {
                        if (!auth())
                          return setMessage("Sign in to report this post.");
                        const reason = prompt(
                          "Why are you reporting this content?",
                        );
                        if (reason?.trim())
                          try {
                            await json(
                              "/community/posts/" + r.id + "/report",
                              "POST",
                              { reason },
                            );
                            setMessage("Report submitted to moderators.");
                          } catch (e) {
                            setMessage((e as Error).message);
                          }
                      }}
                    >
                      Report
                    </button>
                  </Show>
              </OverflowMenu>
            </div>
            <Show when={message()}>
              <p role="status">{message()}</p>
            </Show>
            <PageUpdated date={latestRevision([r.publicUpdatedAt, r.publishedAt])} />
          </article>
          <ArticleLinks title="Related posts" articles={r.relatedArticles} />
          <DiscussionDisclosure bind={el => discussion = el} id="comments" title="Reflections"
            count={count()} signed={p.signed} onToggle={setExpanded} requireSignIn={() => setGuestReflection(true)}>
            <Show when={expanded()}>
              <WallDiscussion
                item={r}
                signed={p.signed}
                detailCount={setCount}
                posted={() => setCount((n) => n + 1)}
              />
            </Show>
          </DiscussionDisclosure>
          <Show when={guestReflection() && !p.signed}>
            <ReaderSignInPrompt
              reason="to view reflections."
              close={() => setGuestReflection(false)}
            />
          </Show>
        </section>
        <Show
          when={headings().length}
          fallback={
            <Contributors
              account={me()}
              revision={0}
              changed={() => {
                void refetch();
              }}
            />
          }
        >
          <nav
            ref={contents}
            class="community-wall-rail community-reading-toc ux-menu-list"
            aria-label="Article contents"
          >
            <h2 class="ux-rail-title">In this article</h2>
            <ol>
              <For each={headings()}>
                {(h) => (
                  <li
                    style={{
                      "--toc-depth":
                        Number(h.tagName[1]) -
                        Math.min(
                          ...headings().map((n) => Number(n.tagName[1])),
                        ),
                    }}
                  >
                    <a
                      aria-current={active() === h.id ? "location" : undefined}
                      href={"#" + encodeURIComponent(h.id)}
                      dir="auto"
                    >
                      {h.textContent}
                    </a>
                  </li>
                )}
              </For>
            </ol>
          </nav>
        </Show>
        <Show when={image()}>
          <WallDialog title="Image viewer" close={() => setImage("")}>
            <CommunityImage
              src={image()}
              alt={
                image() === mediaUrl(author.photo || author.avatarFallback)
                  ? author.name
                  : title
              }
              private={!!r.status && r.status !== "published"}
            />
          </WallDialog>
        </Show>
        <Show when={share()}>
          <ShareOptions
            title={title}
            text={r.excerpt || ""}
            path={r.shareUrl || r.url}
            community={{
              author: author.name,
              handle: author.handle,
              image: mediaUrl(
                previewImage || author.photo || author.avatarFallback,
              ),
              excerpt: (r.blogCommentSlug ? r.subtitle : r.excerpt) || title,
            }}
            close={() => setShare(false)}
          />
        </Show>
      </main>
    </WallReactionsProvider>
  );
}

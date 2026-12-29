import { onSessionReady } from "../account/google-sign-in";
import { PageMetadata, latestRevision, PageUpdated, excerpt } from "../../shared/page-metadata";
import { publishBookPagination } from "../reader/book-pagination";
import { SelectedFilterPills } from "../../shared/selected-filter-pills";
import { WallReactionsProvider } from "./wall-reactions";
import {
  createSignal,
  createMemo,
  createEffect,
  createResource,
  For,
  Show,
  onMount,
  onCleanup,
} from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";

import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { FilterSearch } from "../../shared/filter-search";
import { SignInButton } from "../account/sign-in-button";
import { Avatar, CommunityComposeLink, FollowButton, WallDialog } from "./wall-controls";
import { MemberSummary, WallProfile } from "./wall-profile";
import { WallComposer } from "./wall-composer";
import { WallEntry, microType } from "./wall-entry";
import { normalizeWallTag } from "./wall-tags";

export const categories = [
  "Tafsir",
  "Hadith",
  "Topical",
  "Fiqh",
  "Sciences",
  "Aqidah",
  "Sirah",
  "History",
  "Spirituality",
];
const filters = [
  ["article", "Articles"],
  ["note", "Posts"],
  ["comment", "Comments"],
  ["like", "Likes"],
];

export function Contributors(p: {
  account?: Row;
  changed: () => void;
  revision: number;
}) {
  const [search, setSearch] = createSignal(false),
    [query, setQuery] = createSignal(""),
    [term, setTerm] = createSignal("");
  createEffect(() => {
    const q = query().trim();
    const timer = setTimeout(() => setTerm(q), 200);
    onCleanup(() => clearTimeout(timer));
  });
  const [people, { refetch }] = createResource(
    () => ({ revision: p.revision }),
    async () => {
      try {
        return { rows: (await json("/community/contributors")).contributors };
      } catch {
        return { error: "Contributors could not be loaded." };
      }
    },
  );
  const [results] = createResource(
    () => search() && (term() || false),
    async (q) => {
      try {
        return await json("/community/authors?q=" + encodeURIComponent(q));
      } catch {
        return { error: "Search could not be completed." };
      }
    },
  );
  const close = () => {
    setSearch(false);
    setQuery("");
    setTerm("");
  };
  return (
    <aside class="community-wall-rail" aria-label="Community contributors">
      <button
        class="ux-rail-search community-search-trigger"
        onClick={() => setSearch(true)}
      >
        <Icon name="search" /> Search Contributors
      </button>
      <h2 class="ux-rail-title">Top contributors</h2>
      <p>Public posts, reflections, and comments</p>
      <Show when={people()?.error}>
        <p>
          {people()?.error} <button onClick={() => refetch()}>Try again</button>
        </p>
      </Show>
      <For each={people()?.rows}>
        {(a) => (
          <div class="community-person">
            <a href={"/community/@" + a.handle} aria-label={a.name}>
              <Avatar author={a} />
            </a>
            <div>
              <a dir="auto" href={"/community/@" + a.handle}>
                {a.name}
              </a>
              <small>
                {a.contributions}{" "}
                {Number(a.contributions) === 1
                  ? "contribution"
                  : "contributions"}
              </small>
            </div>
            <Show
              when={a.handle !== p.account?.author?.handle}
              fallback={<small>You</small>}
            >
              <FollowButton
                author={a}
                following={p.account?.subscriptions?.some(
                  (author: Row) => author.handle === a.handle,
                )}
                changed={p.changed}
              />
            </Show>
          </div>
        )}
      </For>
      <Show when={people()?.rows?.length === 0}>
        <p>Contributors will appear as public writing is shared.</p>
      </Show>
      <a class="home-community-explore" href="/notebook">
        <Icon name="journal-text" />
        <span>
          <strong>My Notebook</strong>
          <small>Your private reading notes</small>
        </span>
        <Icon name="arrow-right" />
      </a>
      <p>
        Writing here reflects the author’s perspective. Community posts are not
        scholarly verification.
      </p>
      <Show when={search()}>
        <WallDialog title="Search Contributors" close={close}>
          <FilterSearch
            label="Name or handle"
            placeholder="Search by name or @handle"
            value={query()}
            onChange={setQuery}
          />
          <p role="status">
            {!query().trim()
              ? "Find people by their name or handle."
              : term() !== query().trim() || results.loading
                ? "Searching…"
                : results()?.error ||
                  (results()?.hasMore
                    ? "Showing the first 20 people. Refine your search to see more."
                    : results()?.authors?.length
                      ? results()?.authors.length + " found."
                      : "No people found. Try another name or handle.")}
          </p>
          <Show
            when={!!term() && term() === query().trim() && !results.loading}
          >
            <For each={results()?.authors}>
              {(a) => (
                <a class="community-person" href={"/community/@" + a.handle}>
                  <Avatar author={a} />
                  <span>
                    {a.name}
                    <small>@{a.handle}</small>
                  </span>
                </a>
              )}
            </For>
          </Show>
        </WallDialog>
      </Show>
    </aside>
  );
}

function Alerts() {
  const [items, setItems] = createSignal<Row[]>([]),
    [shown, setShown] = createSignal(20),
    [error, setError] = createSignal("");
  onMount(() => {
    let active = true,
      loading = false;
    async function refresh() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const data = await json("/community/alerts");
        if (!active || document.hidden) return;
        const merged = new Map<string, Row>();
        for (const r of [...data.items, ...items()])
          if (!merged.has(r.id)) merged.set(r.id, r);
        setItems([...merged.values()].slice(0, 101));
        setError("");
        if (data.count && data.items.length) {
          await json("/community/alerts/read", "PUT", {
            through: data.through,
          });
          window.dispatchEvent(new Event("community-alerts-read"));
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        loading = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    onCleanup(() => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    });
  });
  const verbs: Record<string, string> = {
    post: "published",
    reply: "replied on",
    reflection: "reflected on",
    like: "liked",
    dislike: "reacted to",
    repost: "reposted",
  };
  return (
    <Show when={items().length || error()}>
      <section class="community-alerts">
        <h2>New alerts</h2>
        <p>
          Activity from people you follow, and replies or reactions to your
          contributions.
        </p>
        <For each={items().slice(0, shown())}>
          {(a) => (
            <Show when={/^\/(?!\/)/.test(a.url)}>
              <a href={a.url}>
                {a.author.name} {verbs[a.kind] || "updated"} {a.title}.{" "}
                <Show when={Number.isFinite(Date.parse(a.createdAt))}>
                  <time datetime={a.createdAt}>
                    {new Date(a.createdAt).toLocaleString()}
                  </time>
                </Show>
              </a>
            </Show>
          )}
        </For>
        <Show when={shown() < items().length}>
          <button onClick={() => setShown(shown() + 20)}>
            Show more alerts
          </button>
        </Show>
        <p role="status">{error()}</p>
      </section>
    </Show>
  );
}

function Feed(p: {
  first: Row | undefined;
  loading: boolean;
  refetch: () => void;
  endpoint: string;
  query: string;
  scope: string;
  signed: boolean;
  account?: Row;
  tagHref: (tag: string) => string;
  changed: () => void;
  edit: (r: Row) => void;
}) {
  const [extra, setExtra] = createSignal<Row[]>([]),
    [last, setLast] = createSignal<Row>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const page = () => last() || p.first;
  if (p.scope === "blog") {
    publishBookPagination(() => ({
      previous: page()?.previousOffset == null ? undefined : page()?.previousOffset ? "/blog?o=" + page()?.previousOffset : "/blog",
      next: page()?.hasMore ? "/blog?o=" + page()?.offset : undefined,
    }));
  }
  const items = createMemo<Row[]>(() => {
    const seen = new Set<string>();
    return [...(p.first?.items || []), ...extra()].filter((r) => {
      const id = r.activity + ":" + r.id;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  });
  const groups = createMemo<Row[][]>((previous) => {
    const groups: Row[][] = [];
    for (const r of items()) {
      const prev = groups.at(-1);
      if (prev && microType(r) && microType(prev[0]) === microType(r))
        prev.push(r);
      else groups.push([r]);
    }
    return groups.map((group, i) =>
      previous[i]?.[0] === group[0] && previous[i].length === group.length
        ? previous[i]
        : group,
    );
  }, []);
  async function more() {
    const prev = page();
    if (!prev?.hasMore || busy()) return;
    setBusy(true);
    setError("");
    const params = new URLSearchParams(p.query);
    params.set("offset", String(prev.offset));
    if (prev.cursor) params.set("cursor", prev.cursor);
    try {
      const data = await json(p.endpoint + "?" + params);
      if (data.hasMore && data.offset <= prev.offset)
        throw Error("Feed pagination did not advance.");
      setExtra([...extra(), ...data.items]);
      setLast(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  let sentinel!: HTMLDivElement;
  const [manual, setManual] = createSignal(false);
  onMount(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !error()) void more();
      },
      { rootMargin: "250px" },
    );
    createEffect(() => {
      observer.disconnect();
      if (
        page()?.hasMore &&
        !busy() &&
        !error() &&
        (manual() || !p.first?.items?.every((r: Row) => !!microType(r)))
      )
        observer.observe(sentinel);
    });
    onCleanup(() => observer.disconnect());
  });
  const entry = (item: Row) => (
    <WallEntry
      item={item}
      signed={p.signed}
      account={p.account}
      tagHref={p.tagHref}
      changed={p.changed}
      edit={p.edit}
    />
  );
  return (
    <WallReactionsProvider>
      <div class="community-wall-list" aria-label={p.scope === "blog" ? "Blog articles" : "Activity wall"}>
        <For each={groups()}>
          {(group) => (
            <>
              <For each={group.slice(0, 10)}>{entry}</For>
              <Show when={group.length > 10}>
                <details class="community-activity-overflow">
                  <summary>
                    Show {group.length - 10} more{" "}
                    {group.length === 11 ? "activity" : "activities"}
                  </summary>
                  <For each={group.slice(10)}>{entry}</For>
                </details>
              </Show>
            </>
          )}
        </For>
        <p role="status">
          {p.loading || busy()
            ? "Loading…"
            : error() ||
              p.first?.error ||
              (!items().length
                ? p.scope === "mine"
                  ? "Your wall is ready. Write a post or copy a saved notebook note."
                  : p.scope === "following"
                    ? "Follow an author to see their posts, reflections, and comments here."
                    : p.scope === "blog" ? "No articles yet." : "No activity yet."
                : !page()?.hasMore
                  ? "You’re all caught up."
                  : "")}
        </p>
        <div ref={sentinel} />
        <Show when={page()?.hasMore || p.first?.error}>
          <button
            class="btn btn-sm btn-outline-secondary"
            disabled={busy() || p.loading}
            onClick={() => {
              setManual(true);
              if (p.first?.error) void p.refetch();
              else void more();
            }}
          >
            {p.first?.error || error() ? "Try again" : "Load more"}
          </button>
        </Show>
      </div>
    </WallReactionsProvider>
  );
}

export function CommunityWall(p: { memberHandle?: string }) {
  const loc = useLocation(),
    go = useNavigate();
  const blog = () => /^\/blog\/?$/.test(loc.pathname);
  const endpoint = () => blog() ? "/blog/archive" : "/community/feed";
  const scope = () => blog() ? "blog" :
    loc.pathname.replace(/\/$/, "").split("/")[2] || "everyone";
  const mine = () => scope() === "mine",
    following = () => scope() === "following";
  const title = () =>
    p.memberHandle ? "Member profile" : blog() ? "Pearls of the Deep" : mine() ? "My profile" : following() ? "Following" : "Community";
  const [uid, setUid] = createSignal(""),
    [revision, setRevision] = createSignal(0),
    [composer, setComposer] = createSignal<Row>(),
    [status, setStatus] = createSignal("");
  let newPostDraft: Row | undefined;
  onSessionReady(() => setUid(auth()?.uid || ""));
  onMount(() => {
    if (mine()) {
      setStatus(sessionStorage.getItem("community-publication-notice") || "");
      sessionStorage.removeItem("community-publication-notice");
    }
  });
  const [me, { refetch }] = createResource(
    () => uid() || false,
    async () => {
      try {
        return await json("/community/me");
      } catch (e) {
        return { error: (e as Error).message };
      }
    },
  );
  const [member, { refetch: reloadMember }] = createResource(
    () => p.memberHandle && uid(),
    async () => {
      try {
        return await json("/community/authors/" + encodeURIComponent(p.memberHandle!));
      } catch (e) {
        return { error: (e as Error).message };
      }
    },
  );
  const viewedAuthor = () => uid() && p.memberHandle && !member.loading && member()?.author;
  async function changed() {
    if (uid()) await Promise.all([refetch(), p.memberHandle && reloadMember()]);
    setRevision((r) => r + 1);
  }
  async function edit(r: Row) {
    if (r.kind === "article") return go("/community/write?edit=" + r.id);
    try {
      const { post } = await json(
        "/community/posts/" + encodeURIComponent(r.id) + "?edit=1",
      );
      if (post.kind === "article" && !r.convertToNote)
        return go("/community/write?edit=" + post.id);
      if (post.kind === "article") {
        const key = "community-convert-note-" + post.id,
          staged = JSON.parse(sessionStorage.getItem(key) || "null");
        sessionStorage.removeItem(key);
        const source =
          staged &&
          staged.handle === me()?.author?.handle &&
          staged.version === post.version
            ? staged
            : {
                title: post.draftTitle,
                markdown: [post.subtitle, post.markdown]
                  .filter(Boolean)
                  .join("\n\n"),
                coverUrl: post.coverUrl,
              };
        setComposer({
          post: {
            ...post,
            ...source,
            draftTitle: source.title,
            convertToNote: true,
          },
        });
      } else setComposer({ post });
    } catch (e) {
      setStatus((e as Error).message);
    }
  }
  const params = () => new URLSearchParams(loc.search),
    filterParams = createMemo(() => new URLSearchParams(uid() ? loc.search : "")),
    category = () => categories.find(c => c === filterParams().get("category")) || "",
    tags = () => [...new Set(filterParams().getAll("tag").map(normalizeWallTag).filter(Boolean))];
  const activityFilters = () => [
    ["all", "All activity"],
    ...(mine()
      ? [
          ["draft", "Drafts"],
          ["hidden", "Hidden"],
        ]
      : []),
    ...filters,
  ];
  const kind = () =>
    category() || tags().length
      ? "article"
      : activityFilters().find(
          ([key]) => key === (filterParams().get("filter") || filterParams().get("kind")),
        )?.[0] || "all";
  const apiQuery = () => {
    if (blog()) return new URLSearchParams({offset: params().get("o") || "0"}).toString();
    const q = new URLSearchParams({
      scope: p.memberHandle ? "everyone" : scope(),
      kind: kind(),
      ...(category() && { category: category() }),
    });
    if (p.memberHandle) {
      q.set("author", p.memberHandle);
      for (const key of ["offset", "cursor"]) {
        const value = params().get(key);
        if (value) q.set(key, value);
      }
    }
    for (const tag of tags()) q.append("tag", tag);
    return q.toString();
  };
  const feedKey = () =>
    (!p.memberHandle || !!viewedAuthor()) &&
    ((!mine() && !following()) || !!uid()) &&
    [apiQuery(), uid(), revision()].join("|");
  const [first, { refetch: reloadFeed }] = createResource(
    feedKey,
    async (key) => {
      try {
        const query = key.split("|")[0];
        if (!blog()) return await json(endpoint() + "?" + query);
        const page = await json("/blog/archive/cards?" + query);
        if (!page.items.length) return page;
        const ids = page.items.map((item: Row) => item.id).join(",");
        const state = await json("/community/blog-feed-state?ids=" + ids);
        const byId = new Map(state.items.map((entry: Row) => [String(entry.id), entry] as const));
        return {...page, items: page.items.filter((item: Row) => byId.has(String(item.id))).map((item: Row) =>
          Object.assign({}, item, byId.get(String(item.id))))};
      } catch (e) {
        return { error: (e as Error).message };
      }
    },
  );
  const feedDescription = () => {
    const fallback = "Reader posts, articles, and conversations about Quran and hadith.";
    if (scope() !== "everyone" || uid()) return fallback;
    const snippets = (first()?.items || []).filter((r: Row) => !r.status || r.status === "published").slice(0, 3)
      .map((r: Row) => {
        const author = r.activity === "repost" ? r.repostedBy : r.author;
        const verb = r.activity === "repost" ? "reposted" : r.kind === "like" ? "liked" : r.kind === "comment" ? "commented" : "posted";
        const subject = excerpt(r.excerpt || r.title || "", 90);
        return subject && (author?.name || "A reader") + " " + verb + ": " + subject;
      }).filter(Boolean);
    return snippets.length ? "Recent community activity — " + snippets.join(" • ") : fallback;
  };
  const archiveTitle = () => "Pearls of the Deep blog" + (first()?.pageNumber > 1 ? " | Page " + first()?.pageNumber : "");
  const archiveDescription = () => "Read Pearls of the Deep articles exploring Islamic faith, spiritual growth, Quran, hadith, and lessons for everyday life." +
    (first()?.pageNumber > 1 ? " Browse page " + first()?.pageNumber + " of the article archive." : "");
  const updated = createMemo(() => {
    if (scope() !== "everyone" || first.loading) return "";
    return latestRevision((first()?.items || []).filter((r: Row) => !r.status || r.status === "published")
      .flatMap((r: Row) => [r.publicUpdatedAt, r.activityAt, r.publishedAt, r.createdAt]));
  });
  function tagHref(tag: string) {
    if (blog() || p.memberHandle) return "/community?filter=article&tag=" + encodeURIComponent(tag);
    const q = params(), selected = tags();
    q.delete("offset");
    q.delete("cursor");
    q.delete("kind");
    q.set("filter", "article");
    q.delete("tag");
    for (const value of selected.includes(tag) ? selected.filter(t => t !== tag) : [...selected, tag]) q.append("tag", value);
    return loc.pathname + "?" + q;
  }
  function filter(key: string, value: string) {
    const q = params();
    q.delete("offset");
    q.delete("cursor");
    q.delete("kind");
    if (value && value !== "all") q.set(key, value);
    else q.delete(key);
    if (key === "category" && value) q.set("filter", "article");
    if (key === "filter" && value !== "article") {
      q.delete("tag");
      q.delete("category");
    }
    go(loc.pathname + (q.size ? "?" + q : ""), { scroll: false });
  }
  createEffect(() => {
    const key = params().get("editPost");
    if (mine() && uid() && key && /^\d+$/.test(key)) {
      const q = params();
      const convertToNote = q.get("convertToNote") === "1";
      q.delete("editPost");
      q.delete("convertToNote");
      go(loc.pathname + (q.size ? "?" + q : ""), {
        replace: true,
        scroll: false,
      });
      void edit({ id: key, kind: "note", convertToNote });
    }
  });
  createEffect(() => {
    const key = params().get("shareNote");
    if (p.memberHandle || !key || !/^community-share-[a-z0-9-]+$/.test(key) || !uid()) return;
    const markdown = sessionStorage.getItem(key);
    if (markdown === null) {
      setStatus(
        "This shared text is no longer available. Please share it again.",
      );
      return;
    }
    newPostDraft = { markdown };
    setComposer({});
    sessionStorage.removeItem(key);
    const q = params();
    q.delete("shareNote");
    go(loc.pathname + (q.size ? "?" + q : ""), {
      replace: true,
      scroll: false,
    });
  });
  return (
    <main class="community-wall-page">
      <PageMetadata browserTitle={viewedAuthor()?.publicName ? [viewedAuthor().publicName, "Community"]
        : blog() ? ["Blog", first()?.pageNumber > 1 && "Page " + first()!.pageNumber] : title()}
        title={viewedAuthor()?.publicName || (blog() ? archiveTitle() : scope() === "everyone" ? "Hadith Unlocked community" : title())} description={viewedAuthor()?.bio || (blog() ? archiveDescription() : feedDescription())}
        path={blog() ? "/blog/" + (first()?.pageOffset ? "?o=" + first()?.pageOffset : "") : undefined}
        previous={blog() && first()?.previousOffset != null ? "/blog?o=" + first()?.previousOffset : undefined}
        next={blog() && first()?.hasMore ? "/blog?o=" + first()?.offset : undefined}
        modified={updated()} robots={p.memberHandle || mine() || following() ? "noindex,follow" : undefined} />
      <div class="community-wall-columns">
        <section class="community-wall-main">
          <header class="ux-page-heading">
            <h1 class="ux-page-title">{title()}</h1>
            <Show when={!p.memberHandle}><p>
              {blog() ? "Read Pearls of the Deep articles exploring Islamic faith, spiritual growth, Quran, hadith, and lessons for everyday life." : mine()
                ? "Your posts, articles, reflections, comments, and publication drafts."
                : following()
                  ? "The latest writing and conversations from authors you follow."
                  : "Posts, articles, and discussions from the community."}
            </p></Show>
          </header>
          <Show when={p.memberHandle}>
            <Show when={!uid()}>
              <p class="community-wall-notice">Please <SignInButton>sign in</SignInButton> to view this member profile.</p>
            </Show>
            <Show when={uid() && member.loading}><p role="status">Loading profile…</p></Show>
            <Show when={uid() && !member.loading && member()?.error}><p role="status">{member()?.error}</p></Show>
            <Show when={viewedAuthor()}>{author => <>
              <MemberSummary author={author()} account={me()} changed={changed} />
              <div class="community-wall-toolbar"><h2>Activity</h2></div>
            </>}</Show>
          </Show>
          <Show when={!uid() && (mine() || following())}>
            <p class="community-wall-notice">
              Please <SignInButton>sign in</SignInButton> to open your personal
              wall.
            </p>
          </Show>
          <Show when={status() || me()?.error}>
            <p role="status">{status() || me()?.error}</p>
          </Show>
          <Show when={mine() && me()?.author}>
            <WallProfile account={me()!} changed={changed} />
          </Show>
          <Show when={!blog() && !p.memberHandle}>
          <CommunityComposeLink author={me()?.author} open={() => setComposer({})} />
          <Show when={following() && uid()}>
            <Alerts />
          </Show>
          <div class="community-wall-toolbar">
            <h2>
              {mine()
                ? "Your activity"
                : following()
                  ? "From authors you follow"
                  : "In the community"}
            </h2>
            <Show when={uid()}>
              <div>
                <select
                  class="form-select form-select-sm"
                  aria-label="Filter activity"
                  onChange={(e) => filter("filter", e.currentTarget.value)}
                >
                  <For each={activityFilters()}>
                    {([v, label]) => (
                      <option value={v} selected={kind() === v}>
                        {label}
                      </option>
                    )}
                  </For>
                </select>
                <select
                  class="form-select form-select-sm"
                  aria-label="Filter article category"
                  onChange={(e) => filter("category", e.currentTarget.value)}
                >
                  <option value="" selected={!category()}>
                    All categories
                  </option>
                  <For each={categories}>
                    {(c) => <option selected={category() === c}>{c}</option>}
                  </For>
                </select>
                <Show when={tags().length}>
                  <SelectedFilterPills items={tags()} label={tag => tag}
                    remove={tag => go(tagHref(tag), {scroll:false})} clear={() => filter("filter", "all")} />
                </Show>
              </div>
            </Show>
          </div>
          </Show>
          <Show when={feedKey()} keyed>
            {(_key) => (
              <Feed
                first={first.loading ? undefined : first()}
                loading={first.loading}
                refetch={reloadFeed}
                scope={scope()}
                endpoint={endpoint()}
                query={apiQuery()}
                signed={!!uid()}
                account={me()}
                tagHref={tagHref}
                changed={changed}
                edit={edit}
              />
            )}
          </Show>
          <PageUpdated date={updated()} />
        </section>
        <Contributors
          revision={revision() + (uid() ? 1 : 0)}
          changed={changed}
          account={me()}
        />
      </div>
      <Show when={composer()} keyed>
        {(draft) => (
          <WallComposer
            post={draft.post}
            author={me()?.author}
            draft={draft.post ? undefined : newPostDraft}
            close={(value) => {
              if (!draft.post) newPostDraft = value;
              setComposer(undefined);
            }}
            deleted={() => {
              setComposer(undefined);
              setStatus("Post deleted.");
              void changed();
            }}
            saved={(post) => {
              if (!draft.post) newPostDraft = undefined;
              setComposer(undefined);
              setStatus(
                post.status === "pending"
                  ? "Submitted for review."
                  : post.status === "draft"
                    ? "Draft saved."
                    : "Your post is published.",
              );
              go(
                draft.post && post.status === "published" && post.url
                  ? post.url
                  : "/community/mine",
              );
              void changed();
            }}
          />
        )}
      </Show>
    </main>
  );
}

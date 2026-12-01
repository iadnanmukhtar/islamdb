import markdownHelp from "./community-markdown-help.html?raw";
import { expandCommunityReference } from "./community-reference";
import {
  createEffect,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { useLocation, useNavigate } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { auth, json, load, type Row } from "../../shared/data";
import { html, citationUrl, isCitation } from "../../shared/text";
import { promptGoogleSignIn } from "../account/google-sign-in";
import { Icon } from "../../shell/unlocked-shell";
import { categories } from "./community-wall";
import { CommunityImage } from "./wall-media";
import { mediaUrl, WallDialog } from "./wall-controls";
export function Writer() {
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
  const edit =
    new URLSearchParams(loc.search).get("edit") ||
    new URLSearchParams(loc.search).get("post");
  const [signed, setSigned] = createSignal(false),
    [loaded, setLoaded] = createSignal(!edit);
  const [account, setAccount] = createSignal<Row>();
  const [actionsOpen, setActionsOpen] = createSignal(false);
  const [preview, setPreview] = createSignal<Row>(),
    [expanded, setExpanded] = createSignal(false);
  const [notebook, setNotebook] = createSignal(false),
    [query, setQuery] = createSignal("");
  const [linkMode, setLinkMode] = createSignal(""),
    [link, setLink] = createSignal("");
  let timer: ReturnType<typeof setTimeout>,
    revision = 0,
    dirty = false,
    disposed = false;
  let imagePicker!: HTMLInputElement;
  let editor: HTMLTextAreaElement,
    rich: ReturnType<typeof import("./share-editor").install> | undefined;
  const [help, setHelp] = createSignal(false);
  let workspace!: HTMLElement, expandButton!: HTMLButtonElement;
  createEffect(() => {
    if (!expanded()) return;
    const scroll = window.scrollY;
    const background: HTMLElement[] = [];
    for (
      let el: HTMLElement | null = workspace;
      el && el !== document.body;
      el = el.parentElement
    ) {
      for (const sibling of el.parentElement!.children) {
        if (
          sibling instanceof HTMLElement &&
          sibling !== el &&
          !sibling.inert &&
          !sibling.matches("dialog, script, style, link")
        ) {
          sibling.inert = true;
          background.push(sibling);
        }
      }
    }
    onCleanup(() => {
      background.forEach((el) => {
        el.inert = false;
      });
      window.scrollTo({ top: scroll, behavior: "instant" });
      expandButton?.focus({ preventScroll: true });
    });
  });
  function schedule() {
    clearTimeout(timer);
    if (
      post().kind === "article" &&
      !post().convertToArticle &&
      post().markdown.trim()
    )
      timer = setTimeout(() => {
        if (!busy() && dirty && !disposed) void save("draft", true);
      }, 1800);
  }
  function changed() {
    revision++;
    dirty = true;
    setStatus("Unsaved changes");
    schedule();
  }
  onCleanup(() => {
    disposed = true;
    clearTimeout(timer);
    rich?.dispose();
  });
  function hydrate() {
    if (editor) {
      editor.value = post().markdown;
      rich?.hydrate();
    }
  }
  function close() {
    if (busy() || (dirty && !confirm("Discard unsaved changes?"))) return;
    go("/community/mine");
  }
  function field(k: string, v: string) {
    setPost({ ...post(), [k]: v });
    changed();
  }
  onMount(async () => {
    setSigned(!!auth());
    if (!auth()) return;
    void json("/community/me")
      .then(setAccount)
      .catch(() => {});
    const params = new URLSearchParams(loc.search),
      image = params.get("image"),
      ref = params.get("ref");
    const source = params.get("source");
    if (
      !edit &&
      source &&
      /^\/(?:[a-z0-9-]+:[\w.-]+|sharh\/[a-z0-9-]+\/[a-z0-9-]+:[\w.-]+#note-sharh-\d+)$/.test(
        source,
      )
    ) {
      setPost({
        ...post(),
        kind: "note",
        markdown: "[" + source.slice(1) + "](" + source + ")",
      });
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
        const { post } = await json(
          "/community/posts/" + encodeURIComponent(edit) + "?edit=1",
        );
        if (params.get("convert") === "1" && post.kind === "note") {
          const key = "community-convert-" + post.id;
          const draft = JSON.parse(sessionStorage.getItem(key) || "null");

          const staged =
            draft?.uid === auth()?.uid && draft?.version === post.version
              ? draft
              : post;
          setPost({
            ...post,
            kind: "article",
            convertToArticle: true,
            title: staged.title,
            markdown: staged.markdown,
            coverUrl: staged.coverUrl,
          });
        } else setPost({ ...post, title: post.draftTitle ?? post.title });
        setLoaded(true);
      } catch (e: any) {
        setStatus(e.message);
      }
  });
  async function save(action: string, background = false) {
    if (busy() || !loaded() || !post().markdown.trim()) return;
    clearTimeout(timer);
    const start = revision;
    setStatus(action === "publish" ? "Publishing…" : "Saving…");
    setBusy(true);
    try {
      const p = post();
      const { post: saved } = await json(
        "/community/posts" + (p.id ? "/" + p.id : ""),
        p.id ? "PUT" : "POST",
        {
          kind: p.kind,
          title: p.title,
          subtitle: p.subtitle,
          coverUrl: p.coverUrl,
          markdown: p.markdown,
          tags: p.tags,
          category: p.category,
          relatedArticleUrl: p.relatedArticleUrl,
          notifyEmail: false,
          version: p.version,
          convertToArticle: p.convertToArticle,
          action,
        },
      );
      if (disposed) return;
      setPost({
        ...post(),
        id: saved.id,
        version: saved.version,
        status: saved.status,
        url: saved.url,
        isBlog: saved.isBlog,
        convertToArticle: false,
      });
      if (p.convertToArticle)
        sessionStorage.removeItem("community-convert-" + p.id);
      history.replaceState(
        history.state,
        "",
        "/community/write?post=" + saved.id,
      );
      dirty = start !== revision;
      if (dirty) {
        setStatus("Earlier changes saved. Saving your latest edits…");
        schedule();
        return;
      }
      setStatus(
        saved.status === "pending"
          ? "Submitted for moderation."
          : action === "unpublish"
            ? "Publication withdrawn."
            : action === "draft"
              ? background
                ? "Draft saved automatically."
                : "Draft saved."
              : "Published.",
      );
      if (action === "publish") {
        const destination =
          p.id && saved.status === "published" && saved.url
            ? saved.url
            : "/community/mine";
        if (destination === "/community/mine")
          sessionStorage.setItem("community-publication-notice", status());
        go(destination);
      }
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
      hydrate();
      setStatus(cover ? "Cover selected." : "Image inserted.");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
      if (dirty) schedule();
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
      hydrate();
    } catch (e: any) {
      setStatus(e.message);
    }
  }
  async function work(fn: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
      if (dirty && !disposed) schedule();
    }
  }
  const [notes, setNotes] = createSignal<Row[]>([]),
    [more, setMore] = createSignal(false);
  let searchRequest = 0;
  async function findNotes(append = false) {
    const request = ++searchRequest,
      prior = append ? notes() : [];
    try {
      const result = await json(
        "/notebook?" +
          new URLSearchParams({ q: query(), offset: String(prior.length) }),
      );
      if (request === searchRequest) {
        setNotes([...prior, ...result.notes]);
        setMore(result.hasMore);
      }
    } catch (e) {
      if (request === searchRequest) setStatus((e as Error).message);
    }
  }
  function convert() {
    const p = post();
    sessionStorage.setItem(
      "community-convert-note-" + p.id,
      JSON.stringify({
        handle: account()?.author?.handle,
        version: p.version,
        title: p.title,
        markdown: [p.subtitle, p.markdown].filter(Boolean).join("\n\n"),
        coverUrl: p.coverUrl,
      }),
    );
    go("/community/mine?editPost=" + p.id + "&convertToNote=1");
  }
  const heading = () =>
    post().kind === "note"
      ? edit
        ? "Edit post"
        : "Share a post"
      : edit
        ? "Edit article"
        : "Write an article";
  return (
    <main class="ux-system ui-narrow-page community-writer">
      <Title>{heading()} · IslamDB</Title>
      <Show when={!signed() || !loaded()}>
        <h1 class="ux-page-title">{heading()}</h1>
      </Show>
      <Show
        when={signed()}
        fallback={
          <>
            <p class="community-wall-notice" role="status">
              Sign in to open your publication editor.
            </p>
            <button class="ux-primary-action" onClick={promptGoogleSignIn}>
              Sign in to write
            </button>
          </>
        }
      >
        <Show when={loaded()}>
          <section
            class="community-writer-workspace"
            aria-label="Publication editor"
            ref={workspace}
            classList={{ "community-writer-expanded": expanded() }}
            onKeyDown={(e) => {
              if (
                e.key === "Escape" &&
                expanded() &&
                !e.defaultPrevented &&
                !document.querySelector("dialog[open]")
              ) {
                e.preventDefault();
                setExpanded(false);
              }
            }}
          >
            <header>
              <h1 class="ux-page-title">{heading()}</h1>
              <div class="reading-action-bar">
                <button
                  type="button"
                  aria-expanded={notebook()}
                  onClick={() => {
                    setNotebook(!notebook());
                    if (notebook()) void findNotes();
                  }}
                >
                  <Icon name="journal-text" /> From My Notebook
                </button>
                <button
                  type="button"
                  ref={expandButton}
                  aria-label={
                    expanded() ? "Restore article size" : "Expand article"
                  }
                  aria-pressed={expanded()}
                  onClick={() => setExpanded(!expanded())}
                >
                  <Icon
                    name={expanded() ? "fullscreen-exit" : "arrows-fullscreen"}
                  />
                </button>
                <button type="button" aria-label="Close editor" onClick={close}>
                  <Icon name="x-lg" />
                </button>
              </div>
            </header>
            <form onSubmit={(e) => e.preventDefault()}>
              <div class="community-writer-fields">
                <Show when={notebook()}>
                  <section
                    class="community-writer-notebook"
                    aria-label="From My Notebook"
                  >
                    <label>
                      Find a saved note
                      <input
                        placeholder="Search notes"
                        type="search"
                        value={query()}
                        onInput={(e) => {
                          setQuery(e.currentTarget.value);
                          void findNotes();
                        }}
                      />
                    </label>
                    <For each={notes()} fallback={<p>No saved notes found.</p>}>
                      {(n) => (
                        <button
                          type="button"
                          disabled={busy()}
                          onClick={() =>
                            work(async () => {
                              if (
                                post().markdown.trim() &&
                                !confirm(
                                  "Replace the article text with this note?",
                                )
                              )
                                return;
                              const copied = await json(
                                "/community/notebook-copy?source=" +
                                  encodeURIComponent(n.source_key),
                              );
                              setPost({
                                ...post(),
                                title: copied.title,
                                markdown: copied.markdown,
                                tags: copied.tags,
                              });
                              hydrate();
                              changed();
                              setNotebook(false);
                            })
                          }
                        >
                          {n.title || n.source_title || "Untitled note"}
                        </button>
                      )}
                    </For>
                    <Show when={more()}>
                      <button type="button" onClick={() => findNotes(true)}>
                        More notes
                      </button>
                    </Show>
                  </section>
                </Show>
                <input
                  aria-label="Title"
                  class="form-control community-writer-title"
                  dir="auto"
                  maxlength={240}
                  placeholder="Article title (optional)"
                  value={post().title}
                  onInput={(e) => field("title", e.currentTarget.value)}
                />
                <details
                  class="community-post-options"
                  open={!!(post().coverUrl || post().subtitle)}
                >
                  <summary class="ui-disclosure-summary">
                    Subtitle and cover <small>(optional)</small>
                  </summary>
                  <label>
                    Subtitle
                    <input
                      placeholder="Add a short introduction to your article"
                      dir="auto"
                      maxlength={1000}
                      value={post().subtitle || ""}
                      onInput={(e) => field("subtitle", e.currentTarget.value)}
                    />
                  </label>
                  <label>
                    Cover image
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      disabled={busy()}
                      onChange={(e) => {
                        const f = e.currentTarget.files?.[0];
                        if (f) void upload(f, true);
                      }}
                    />
                  </label>
                  <Show when={post().coverUrl}>
                    <CommunityImage
                      alt="Article cover"
                      src={mediaUrl(post().coverUrl)}
                      private
                    />
                    <button type="button" onClick={() => field("coverUrl", "")}>
                      Remove cover
                    </button>
                  </Show>
                </details>
                <div class="reading-action-bar community-composer-media">
                  <button
                    type="button"
                    disabled={busy()}
                    onClick={() => imagePicker.click()}
                  >
                    <Icon name="image" /> Image
                  </button>
                  <input
                    ref={imagePicker}
                    hidden
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={busy()}
                    onChange={async (e) => {
                      const files = Array.from(
                        e.currentTarget.files || [],
                      ).slice(0, 5);
                      e.currentTarget.value = "";
                      for (const file of files) await upload(file);
                    }}
                  />
                  <For each={["Link", "Video"]}>
                    {(mode) => (
                      <button
                        type="button"
                        onClick={() => {
                          setStatus("");
                          setLinkMode(mode);
                          setLink("");
                        }}
                      >
                        <Icon
                          name={mode === "Link" ? "link-45deg" : "play-btn"}
                        />{" "}
                        {mode}
                      </button>
                    )}
                  </For>
                </div>
                <For
                  each={[
                    ...post().markdown.matchAll(
                      /!\[([^\]\n]*)\]\([^\s)]+(?:\s+"[^"]*")?\)/g,
                    ),
                  ]}
                >
                  {(match) => (
                    <div class="community-writer-attachment">
                      <span>{match[1] || "Attached image"}</span>
                      <button
                        type="button"
                        onClick={() => {
                          field(
                            "markdown",
                            post().markdown.slice(0, match.index!) +
                              post().markdown.slice(
                                match.index! + match[0].length,
                              ),
                          );
                          hydrate();
                        }}
                      >
                        Remove image
                      </button>
                    </div>
                  )}
                </For>
                <div class="community-writing-label">
                  <label for="community-markdown">Article</label>
                  <div data-article-editor-mode />
                </div>
                <div
                  class="community-writer-format"
                  role="group"
                  aria-label="Article formatting"
                >
                  <select
                    id="community-format-style"
                    aria-label="Text style"
                    onChange={(e) =>
                      rich?.format("style", e.currentTarget.value)
                    }
                  >
                    <option value="0">Normal</option>
                    <For each={[1, 2, 3, 4, 5, 6]}>
                      {(n) => <option value={n}>Heading {n}</option>}
                    </For>
                    <option value="subtext">Subtext</option>
                  </select>
                  <For
                    each={[
                      ["bold", "Bold", "type-bold"],
                      ["italic", "Italic", "type-italic"],
                      ["propheticSpeech", "Prophetic speech", "ﷺ"],
                      ["underline", "Underline", "type-underline"],
                      ["strikeThrough", "Strikethrough", "type-strikethrough"],
                      ["subscript", "Subscript", "x₂"],
                      ["superscript", "Superscript", "x²"],
                      ["highlight", "Highlight", "brush"],
                      ["center", "Align center", "text-center"],
                      ["insertOrderedList", "Numbered list", "list-ol"],
                      ["insertUnorderedList", "Bullet list", "list-ul"],
                      ["formatBlock", "Quotation", "quote"],
                      ["divider", "Insert divider", "hr"],
                      ["footnote", "Insert footnote", "A¹"],
                      ["link", "Insert link", "link-45deg"],
                      ["wiki", "Internal note link", "journal-bookmark"],
                      ["removeFormat", "Clear formatting", "eraser"],
                      ["parallel", "Parallel English and Arabic text", "a|ج"],
                    ]}
                  >
                    {([command, label, icon]) => (
                      <button
                        type="button"
                        aria-label={label}
                        title={label}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          rich?.format(
                            command,
                            command === "formatBlock"
                              ? "blockquote"
                              : undefined,
                          )
                        }
                      >
                        {["ﷺ", "x₂", "x²", "A¹", "a|ج"].includes(icon) ? (
                          icon
                        ) : (
                          <Icon name={icon} />
                        )}
                      </button>
                    )}
                  </For>
                  <button
                    type="button"
                    aria-label="Markdown help"
                    title="Markdown help"
                    onClick={() => setHelp(true)}
                  >
                    <Icon name="question-circle" />
                  </button>
                </div>
                <textarea
                  id="community-markdown"
                  ref={(el) => {
                    editor = el;
                    void import("./share-editor").then(({ install }) => {
                      if (!disposed && el.parentNode) rich = install(el);
                    });
                  }}
                  aria-label="Article"
                  data-article-editor
                  rows="16"
                  dir="auto"
                  placeholder="Start writing your article…"
                  value={post().markdown}
                  onInput={(e) => {
                    field("markdown", e.currentTarget.value);
                    void expandCommunityReference(editor, e as InputEvent);
                  }}
                  onPaste={(e) => {
                    const f = Array.from(e.clipboardData?.files || []).find(
                      (f) => f.type.startsWith("image/"),
                    );
                    if (f) {
                      e.preventDefault();
                      void upload(f);
                    }
                  }}
                />
                <details class="community-post-options">
                  <summary class="ui-disclosure-summary">
                    Insert passage
                  </summary>
                  <label>
                    Citation
                    <input
                      placeholder="quran:2:255"
                      value={ref()}
                      onInput={(e) => setRef(e.currentTarget.value)}
                    />
                  </label>
                  <button type="button" onClick={embed}>
                    Insert passage
                  </button>
                </details>
                <div class="community-writer-taxonomy">
                  <label>
                    Category
                    <select
                      value={post().category || ""}
                      onChange={(e) => field("category", e.currentTarget.value)}
                    >
                      <option value="">Uncategorized</option>
                      <For each={categories}>{(c) => <option>{c}</option>}</For>
                    </select>
                  </label>
                  <label>
                    Tags
                    <input
                      maxlength={500}
                      placeholder="e.g. prayer, Ramadan, family"
                      aria-describedby="community-tags-help"
                      value={post().tags}
                      onInput={(e) => field("tags", e.currentTarget.value)}
                    />
                    <small id="community-tags-help">
                      Separate tags with commas.
                    </small>
                  </label>
                </div>
                <label>
                  Related article
                  <input
                    maxlength={2000}
                    placeholder="Paste a Community or Blog article link"
                    value={post().relatedArticleUrl || ""}
                    onInput={(e) =>
                      field("relatedArticleUrl", e.currentTarget.value)
                    }
                  />
                  <small>
                    Link another published article. Related posts also include
                    articles with matching categories or tags.
                  </small>
                </label>
                <div class="community-writer-preferences">
                  <Show when={post().id}>
                    <Show
                      when={
                        !post().isBlog &&
                        post().kind === "article" &&
                        !post().convertToArticle &&
                        post().status !== "hidden"
                      }
                    >
                      <button type="button" disabled={busy()} onClick={convert}>
                        Convert to Post
                      </button>
                    </Show>
                    <Show
                      when={["pending", "published"].includes(post().status)}
                    >
                      <button
                        type="button"
                        disabled={busy()}
                        onClick={() => {
                          if (confirm("Withdraw this publication?"))
                            void save("unpublish");
                        }}
                      >
                        Unpublish
                      </button>
                    </Show>
                    <button
                      type="button"
                      disabled={busy()}
                      onClick={() => {
                        if (confirm("Delete this post and its discussion?"))
                          void work(async () => {
                            await json(
                              "/community/posts/" + post().id,
                              "DELETE",
                              {
                                version: post().version,
                              },
                            );
                            go("/community/mine");
                          });
                      }}
                    >
                      Delete post
                    </button>
                  </Show>
                  <Show when={account()?.admin && post().kind === "article"}>
                    <div class="form-check form-switch community-writer-blog-option">
                      <input
                        id="community-writer-blog"
                        class="form-check-input"
                        role="switch"
                        aria-describedby={!post().isBlog && post().status !== "published" ? "community-writer-blog-help" : undefined}
                        type="checkbox"
                        checked={!!post().isBlog}
                        disabled={
                          busy() ||
                          (!post().isBlog && post().status !== "published")
                        }
                        onChange={(e) => {
                          const enabled = e.currentTarget.checked;
                          e.currentTarget.checked = !enabled;
                          void work(async () => {
                            await json(
                              "/community/posts/" + post().id + "/blog",
                              "PUT",
                              { enabled },
                            );
                            setPost({ ...post(), isBlog: enabled });
                          });
                        }}
                      />
                      <label class="form-check-label" for="community-writer-blog">Blog post</label>
                      <Show
                        when={!post().isBlog && post().status !== "published"}
                      >
                        <small id="community-writer-blog-help">
                          Publish the article first to add it to the Blog.
                        </small>
                      </Show>
                    </div>
                  </Show>
                </div>
                <p class="community-writer-draft-help">
                  Drafts save automatically as you write. Your first publication
                  will be reviewed by a moderator.
                </p>
              </div>
              <footer>
                <button
                  type="button"
                  class="community-writer-actions-toggle"
                  aria-controls="community-article-actions"
                  aria-expanded={actionsOpen()}
                  onClick={() => setActionsOpen(!actionsOpen())}
                >
                  Article actions{" "}
                  <Icon name={actionsOpen() ? "chevron-down" : "chevron-up"} />
                </button>
                <div
                  id="community-article-actions"
                  class="community-writer-action-panel"
                  classList={{ "community-writer-actions-open": actionsOpen() }}
                >
                  <div class="community-writer-publish">
                    <Show when={!post().isBlog || account()?.admin}>
                      <button
                        type="button"
                        class="ux-primary-action"
                        disabled={busy() || !post().markdown.trim()}
                        onClick={() => save("publish")}
                      >
                        {post().status === "published" ? "Update" : "Publish"}
                      </button>
                    </Show>
                    <button
                      type="button"
                      class="ux-secondary-action"
                      disabled={busy() || !post().markdown.trim()}
                      onClick={() => save("draft")}
                    >
                      Save draft
                    </button>
                    <button
                      type="button"
                      class="ux-secondary-action"
                      disabled={busy() || !post().markdown.trim()}
                      onClick={() =>
                        work(async () =>
                          setPreview(
                            await json("/community/preview", "POST", {
                              kind: post().kind,
                              markdown: post().markdown,
                            }),
                          ),
                        )
                      }
                    >
                      Preview
                    </button>
                    <button
                      class="ux-text-action"
                      type="button"
                      disabled={busy()}
                      onClick={close}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <p class="community-writer-save-status" role="status">
                  {status()}
                </p>
              </footer>
            </form>
          </section>
        </Show>
        <Show when={!loaded()}>
          <p role="status">{status() || "Loading editor…"}</p>
        </Show>
        <Show when={linkMode()}>
          <WallDialog
            title={linkMode() === "Video" ? "Add a video" : "Add a link"}
            close={() => setLinkMode("")}
            busy={busy()}
          >
            <form
              class="community-writer-link-form"
              onSubmit={(e) => {
                e.preventDefault();
                void work(async () => {
                  await json("/community/link-preview", "POST", {
                    url: link(),
                  });
                  field(
                    "markdown",
                    [post().markdown, link()].filter(Boolean).join("\n\n"),
                  );
                  hydrate();
                  setLinkMode("");
                });
              }}
            >
              <label>
                {linkMode()} URL
                <input
                  type="url"
                  required
                  placeholder="https://"
                  value={link()}
                  onInput={(e) => setLink(e.currentTarget.value)}
                />
              </label>
              <p role="status">{status()}</p>
              <footer>
                <button
                  type="button"
                  disabled={busy()}
                  onClick={() => setLinkMode("")}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  class="ux-primary-action"
                  disabled={busy()}
                >
                  Add preview
                </button>
              </footer>
            </form>
          </WallDialog>
        </Show>
        <Show when={help()}>
          <WallDialog title="Markdown help" close={() => setHelp(false)}>
            <div class="community-writing-help" innerHTML={markdownHelp} />
            <button
              type="button"
              class="ux-primary-action"
              onClick={() => setHelp(false)}
            >
              Got it
            </button>
          </WallDialog>
        </Show>
        <Show when={preview()}>
          {(data) => (
            <WallDialog
              title="Article preview"
              close={() => setPreview(undefined)}
            >
              <h3>{post().title || data().title}</h3>
              <p>{post().subtitle}</p>
              <div
                class="prose notebook-markdown"
                innerHTML={html(data().html, true)}
              />
            </WallDialog>
          )}
        </Show>
      </Show>
    </main>
  );
}

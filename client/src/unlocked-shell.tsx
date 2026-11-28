import { QuranNavigationDrawer } from "./quran-navigation-drawer";
import { activeCollection, collections } from "./collections";
import {
  For,
  Show,
  createSignal,
  createResource,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router";
import { auth, json, type Row } from "./data";
import { scripts, script, chooseScript } from "./reader-settings";

export function Icon(p: { name: string }) {
  return <i class={"bi bi-" + p.name} aria-hidden="true" />;
}
const menu = [
  [
    "Read & study",
    [
      ["Quran", "/quran", "quran-icon.svg"],
      ["Study by ayah", "/quran/1", "study"],
      ["Mushaf", "/quran/page", "book"],
      ["Translations", "/books?translation", "translate"],
      ["Tafsir", "/books?tafsir", "tafsir"],
      ["Hadith", "/", "hadith"],
      ["Sirah", "/ibnhisham", "madani.svg"],
    ],
  ],
  [
    "Memorize",
    [
      ["Practice", "/quran/page?memorize", "eye-slash"],
      ["Mudhakkir review", "/quran/review", "arrow-repeat"],
    ],
  ],
  [
    "Community",
    [
      ["Community feed", "/community", "people"],
      ["Blog", "/blog", "newspaper"],
    ],
  ],
  [
    "Personal",
    [
      ["Profile", "/community/mine", "person"],
      ["My Notebook", "/notebook", "sticky"],
      ["My Bookmarks", "/bookmarks", "bookmark"],
      ["Settings", "/settings", "gear"],
    ],
  ],
] as const;
export function Shell() {
  const loc = useLocation(),
    go = useNavigate(),
    quran = () => /^\/quran(?:[:/]|$)/.test(loc.pathname),
    mud = () => loc.pathname === "/quran/review",
    brand = () =>
      mud() ? "Mudhakkir" : quran() ? "Quran Unlocked" : "Ḥadīth Unlocked";
  const [panel, setPanel] = createSignal(""),
    [daily, setDaily] = createSignal<Row>(),
    [err, setErr] = createSignal(""),
    [scope, setScope] = createSignal(""),
    [term, setTerm] = createSignal(""),
    [size, setSize] = createSignal(18);
  const [suggestionQuery, setSuggestionQuery] = createSignal("");
  const [highlight, setHighlight] = createSignal(-1);
  const searchScope = () =>
    scope() === "all" ? "" : scope() || (quran() ? "quran" : "");
  createEffect(() => {
    const q = term().trim(),
      corpus = searchScope();
    setHighlight(-1);
    setSuggestionQuery("");
    if (
      panel() !== "search" ||
      (q.normalize("NFD").match(/[\p{L}\p{N}]/gu) || []).length < 3
    )
      return;
    const params = new URLSearchParams({ q, limit: "8" });
    if (corpus) params.set("corpus", corpus);
    const timer = setTimeout(() => setSuggestionQuery(params.toString()), 180);
    onCleanup(() => clearTimeout(timer));
  });
  const [suggestions] = createResource(
    () => suggestionQuery() || false,
    async (query) =>
      (await json("/search?" + query).catch(() => ({ items: [] })))
        .items as Row[],
  );
  const matches = () =>
    suggestionQuery() && !suggestions.loading ? suggestions() || [] : [];
  const quranCatalog = () => loc.pathname === "/books" && ["mushaf", "translation", "tafsir"].includes(activeCollection(loc.search)[0]);
  let menuClose!: HTMLButtonElement;
  const [signedIn, setSignedIn] = createSignal(false);
  function menuCurrent(url: string) {
    if (url === "/settings") return ["/settings", "/quran/settings"].includes(loc.pathname);
    return loc.pathname === "/books" && url === "/books?" + activeCollection(loc.search)[0];
  }
  let dialog!: HTMLDialogElement, input!: HTMLInputElement;
  async function reminder(another = false, auto = false) {
    try {
      const old = daily();
      const item = await json(
        "/sunnah" +
          (another && old ? "?another=1&id=" + old.id + "&day=" + old.day : ""),
      );
      if (!item) return;
      setDaily(item);
      if (
        !auto ||
        (!panel() &&
          localStorage.getItem("unlocked-sunnah-day") !== String(item.day))
      ) {
        setPanel("daily");
        localStorage.setItem("unlocked-sunnah-day", String(item.day));
      }
    } catch {
      if (!auto) {
        setErr("The reminder could not load.");
        setPanel("daily");
      }
    }
  }
  createEffect(() => {
    if (panel()) {
      if (dialog && !dialog.open) dialog.showModal();
      if (panel() === "search") queueMicrotask(() => input?.focus());
    } else if (dialog?.open) dialog.close();
  });
  const close = () => setPanel("");
  useBeforeLeave(() => {
    close();
    document.querySelectorAll<HTMLButtonElement>(
      '.offcanvas:is(.show,.showing) [data-bs-dismiss="offcanvas"]',
    ).forEach(button => button.click());
  });
  onMount(() => {
    chooseScript(localStorage.getItem("unlocked-script") || "body");
    const n = Number(localStorage.getItem("unlocked-text-size"));
    if (n >= 14 && n <= 24) resize(n);
    void reminder(false, true);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setPanel("search");
      }
    };
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });
  function resize(n: number) {
    n = Math.min(24, Math.max(14, n));
    setSize(n);
    document.documentElement.style.fontSize = n + "px";
    localStorage.setItem("unlocked-text-size", String(n));
  }
  function search(e: SubmitEvent) {
    e.preventDefault();
    if (!term().trim()) return;
    const item = matches()[highlight()];
    if (item) {
      close();
      go(item.url);
      return;
    }
    const params = new URLSearchParams({ q: term().trim() });
    if (searchScope()) params.set("corpus", searchScope());
    close();
    go((searchScope() === "quran" ? "/quran?" : "/?") + params);
  }
  function turn(direction: number) {
    const stream = document.querySelector<HTMLElement>(".chapter-stream");
    if (stream) {
      const url =
        direction < 0
          ? stream.dataset.activePrevious
          : stream.dataset.activeNext;
      if (!url) return;
      const chunk = [
        ...stream.querySelectorAll<HTMLElement>("[data-section-url]"),
      ].find((el) => el.dataset.sectionUrl === url);
      if (chunk) chunk.scrollIntoView();
      else go(url);
      return;
    }
    const dest = document.querySelector<HTMLAnchorElement>(
      direction < 0 ? "[data-reader-prev]" : "[data-reader-next]",
    );
    if (dest) go(dest.getAttribute("href")!);
    else if (direction < 0) history.back();
    else history.forward();
  }
  const community = () =>
    /^\/(?:community|blog|notebook|account)/.test(loc.pathname);
  return (
    <>
      <header class="unlocked-header ux-masthead">
        <div class="unlocked-mast">
          <button type="button" aria-label="Open menu" aria-controls="offcanvas-topnav"
            data-bs-toggle="offcanvas" data-bs-target="#offcanvas-topnav"
            onClick={() => setSignedIn(!!auth())}>
            <Icon name="list" />
          </button>
          <a class="unlocked-brand" href={quran() ? "/quran" : "/"}>
            <img
              src={
                "/static/img/" +
                (mud()
                  ? "quran/mudhakkir.svg"
                  : quran()
                    ? "quran-logo2.svg"
                    : "logo2.svg")
              }
              alt=""
            />
            {brand()}
          </a>
          <nav class="primary">
            <For
              each={[
                ["Quran", "/quran"],
                ["Hadith", "/"],
                ["Books", "/books"],
                ["Community", "/community"],
              ]}
            >
              {([label, url]) => (
                <a
                  classList={{
                    current:
                      label === "Quran"
                        ? quran()
                        : label === "Books"
                          ? loc.pathname === "/books"
                          : label === "Community"
                            ? community()
                            : !quran() &&
                              !community() &&
                              loc.pathname !== "/books",
                  }}
                  href={url}
                >
                  {label === "Community" && <Icon name="people-fill" />} {label}
                </a>
              )}
            </For>
          </nav>
          <button aria-label="Sunnah of the Day" onClick={() => reminder()}>
            <Icon name="sun" />
          </button>
          <button
            class="search-trigger"
            aria-label="Search the library"
            onClick={() => setPanel("search")}
          >
            <Icon name="search" /> <span>Search the library　⌘K</span>
          </button>
          <a class="account-trigger" href="/account" aria-label="Account">
            G
          </a>
        </div>
        <Show when={quran() || quranCatalog()}>
          <nav class="subnav">
            <button
              aria-label="Navigate Quran"
              data-bs-toggle="offcanvas" data-bs-target="#quran-navigation-rail" aria-controls="quran-navigation-rail"
            >
              <Icon name="compass" /> <span>Navigate</span>
            </button>
            <div class="mode-band">
              <select
                aria-label="Quran script"
                value={script()}
                onChange={(e) => chooseScript(e.currentTarget.value)}
              >
                <For each={scripts}>
                  {([id, name]) => <option value={id}>{name}</option>}
                </For>
              </select>
              <select
                aria-label="Reader mode"
                onChange={(e) => {
                  const destination = e.currentTarget.value;
                  e.currentTarget.selectedIndex = 0;
                  go(destination);
                }}
              >
                <option value="/quran">Mode</option>
                <option value="/quran:1:1">Study</option>
                <option value="/quran/tafsir">Tafsir</option>
                <option value="/quran/page/1">Mushaf</option>
                <option value="/quran/page/1?memorize">Practice</option>
                <option value="/quran/review">Mudhakkir</option>
              </select>
              <For
                each={[
                  ["study", "Study", "/quran:1:1"],
                  ["tafsir", "Tafsir", "/quran/tafsir"],
                  ["book", "Mushaf", "/quran/page/1"],
                  ["eye-slash", "Practice", "/quran/page/1?memorize"],
                  ["arrow-repeat", "Mudhakkir", "/quran/review"],
                ]}
              >
                {([icon, label, url]) => (
                  <a
                    href={
                      label === "Practice" &&
                      /^\/quran\/page\/\d+$/.test(loc.pathname)
                        ? loc.pathname + "?memorize"
                        : url
                    }
                    aria-label={label}
                  >
                    <Icon name={icon} /> <span>{label}</span>
                  </a>
                )}
              </For>
            </div>
          </nav>
        </Show>
        <Show when={loc.pathname.endsWith("/settings")}>
          <nav class="subnav settings-nav" aria-label="Settings categories">
            <For
              each={[
                "Reading & listening",
                "Memorization",
                "Notebook & storage",
                "Account & notifications",
              ]}
            >
              {(category, i) => (
                <a href={"#settings-group-" + i()}>{category}</a>
              )}
            </For>
          </nav>
        </Show>
        <Show when={loc.pathname === "/books"}>
          <nav class="subnav collection-nav" aria-label="Book collections">
            <select
              aria-label="Book collection"
              value={activeCollection(loc.search)[0]}
              onChange={(e) => go("/books?" + e.currentTarget.value)}
            >
              <For each={collections}>
                {([id, label]) => (
                  <option
                    value={id}
                    selected={id === activeCollection(loc.search)[0]}
                  >
                    {label}
                  </option>
                )}
              </For>
            </select>
            <For each={collections}>
              {([id, label]) => (
                <a
                  classList={{
                    current: activeCollection(loc.search)[0] === id,
                  }}
                  href={"/books?" + id}
                >
                  {label}
                </a>
              )}
            </For>
          </nav>
        </Show>
        <Show when={community()}>
          <nav class="subnav">
            <For
              each={[
                ["My Notebook", "/notebook"],
                ["My Profile", "/account"],
                ["Following", "/community/following"],
                ["Everyone", "/community"],
                ["Blog", "/blog"],
              ]}
            >
              {([label, url]) => (
                <a classList={{ current: loc.pathname === url }} href={url}>
                  {label}
                </a>
              )}
            </For>
          </nav>
        </Show>
      </header>
      <Show when={quran() || quranCatalog()}><QuranNavigationDrawer /></Show>
      <nav id="offcanvas-topnav" class="offcanvas offcanvas-start" tabindex="-1" aria-labelledby="menu-title">
        <div class="offcanvas-header">
          <h5 id="menu-title" class="offcanvas-title fs-4">Menu</h5>
          <button type="button" class="btn-close" ref={menuClose} aria-label="Close menu" data-bs-dismiss="offcanvas" />
        </div>
        <div class="offcanvas-body">
          <For each={menu}>{([group, items]) => (
            <section class="ux-menu-group ux-menu-list">
              <h2>{group}</h2>
              <ul><For each={items}>{([label, url, icon]) => (
                <li hidden={!signedIn() && (label === "Profile" || label === "My Notebook")}>
                  <a href={label === "Settings" && quran() ? "/quran/settings" : url}
                    aria-current={menuCurrent(url) ? "page" : undefined}
                    onClick={e => { if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) menuClose.click(); }}>
                    {icon.endsWith(".svg")
                      ? <img class="app-menu-icon app-menu-icon-img" src={"/static/img/" + icon} alt="" />
                      : <i class={"app-menu-icon bi bi-" + icon} aria-hidden="true" />}
                    {label}
                  </a>
                </li>
              )}</For></ul>
            </section>
          )}</For>
        </div>
      </nav>
      <dialog
        aria-labelledby="unlocked-dialog-title"
        ref={dialog}
        class={"surface-dialog " + panel()}
        onClose={close}
        onClick={(e) => {
          if (e.target === dialog) {
            const b = dialog.getBoundingClientRect();
            if (
              e.clientX < b.left ||
              e.clientX > b.right ||
              e.clientY < b.top ||
              e.clientY > b.bottom
            )
              close();
          }
        }}
      >
        <div class="dialog-title">
          <h2 id="unlocked-dialog-title">
            {panel() === "search"
                ? "Search the library"
                : "☼  Sunnah of the Day"}
          </h2>
          <button aria-label="Close" onClick={close}>
            <Icon name="x-lg" />
          </button>
        </div>
        <Show when={panel() === "search"}>
          <form onSubmit={search}>
            <div class="command-input">
              <input
                ref={input}
                onKeyDown={(e) => {
                  if (
                    matches().length &&
                    (e.key === "ArrowDown" || e.key === "ArrowUp")
                  ) {
                    e.preventDefault();
                    setHighlight((i) =>
                      e.key === "ArrowDown"
                        ? Math.min(i + 1, matches().length - 1)
                        : Math.max(-1, i - 1),
                    );
                  }
                }}
                aria-label="Search the library"
                placeholder="Search Quran, Tafsir, Translation, Hadith, Sharh, and History..."
                value={term()}
                onInput={(e) => setTerm(e.currentTarget.value)}
              />
              <button>Search</button>
            </div>
            <h3>Search filters</h3>
            <div class="filters">
              <For
                each={[
                  "",
                  "quran",
                  "tafsir",
                  "translation",
                  "hadith",
                  "sharh",
                  "sirah",
                  "community",
                ]}
              >
                {(v) => (
                  <button
                    type="button"
                    aria-pressed={v === searchScope()}
                    onClick={() => setScope(v || "all")}
                  >
                    {v === "sirah" ? "History" : v || "All"}
                  </button>
                )}
              </For>
            </div>
            <div class="search-suggestions">
              <For each={matches()}>
                {(r, i) => (
                  <a
                    href={r.url}
                    classList={{ current: i() === highlight() }}
                    onClick={close}
                  >
                    {r.title || r.url}
                    <small>{r.book}</small>
                  </a>
                )}
              </For>
            </div>
          </form>
        </Show>
        <Show when={panel() === "daily"}>
          <Show when={daily()} fallback={<p>{err()}</p>}>
            {(r) => (
              <div class="daily-card">
                <div class="daily-body">
                  <a
                    class="arabic prose"
                    lang="ar"
                    dir="rtl"
                    href={"/" + r().alias + ":" + r().num}
                    onClick={close}
                  >
                    {r().arabic}
                  </a>
                  <a
                    class="prose"
                    href={"/" + r().alias + ":" + r().num}
                    onClick={close}
                  >
                    {r().english}
                  </a>
                  <a href={"/" + r().alias + ":" + r().num} onClick={close}>
                    {r().bookName} {r().num}
                  </a>
                </div>
                <div class="tools d-flex flex-wrap align-items-center">
                  <button
                    aria-label="Another reminder"
                    onClick={() => reminder(true)}
                  >
                    <Icon name="arrow-clockwise" />
                  </button>
                  <a
                    aria-label="Browse book"
                    href={"/" + r().alias}
                    onClick={close}
                  >
                    <Icon name="hadith" />
                  </a>
                </div>
              </div>
            )}
          </Show>
        </Show>
      </dialog>
      <nav class="reading-dock" aria-label="Reading controls">
        <button aria-label="Back" onClick={() => history.back()}>
          <Icon name="arrow-left-short" />
        </button>
        <button aria-label="Refresh" onClick={() => location.reload()}>
          <Icon name="arrow-clockwise" />
        </button>
        <a href="/community" aria-label="Community">
          <Icon name="people" />
        </a>
        <button
          aria-label="Decrease text size"
          onClick={() => resize(size() - 1)}
        >
          A-
        </button>
        <button aria-label="Reset text size" onClick={() => resize(18)}>
          <Icon name="arrow-counterclockwise" />
        </button>
        <button
          aria-label="Increase text size"
          onClick={() => resize(size() + 1)}
        >
          A+
        </button>
        <button aria-label="Previous page" onClick={() => turn(-1)}>
          <Icon name="chevron-left" />
        </button>
        <button aria-label="Next page" onClick={() => turn(1)}>
          <Icon name="chevron-right" />
        </button>
      </nav>
    </>
  );
}

export function Footer() {
  const loc = useLocation(),
    quran = () => /^\/quran(?:[:/]|$)/.test(loc.pathname);
  const showSupportLink = () => {
    const query = new URLSearchParams(loc.search);
    return !/^\/quran\/(review|page)(?:\/|$)/.test(loc.pathname) && !query.has("memorize") && !query.has("review");
  };
  return (
    <footer class="site-footer ux-footer">
      <div class="ux-footer-inner">
        <a class="ux-footer-brand" href={quran() ? "/quran" : "/"}>
          <img
            width="24"
            height="24"
            alt=""
            src={
              quran() ? "/static/img/quran-logo2.svg" : "/static/img/logo2.svg"
            }
          />
          {quran() ? "Quran Unlocked" : "Ḥadīth Unlocked"}
        </a>
        <nav aria-label="Explore">
          <a href="/quran">Quran</a>
          <a href="/books">Books</a>
          <a href="/community">Community</a>
        </nav>
        <nav aria-label="About and support">
          <a href="/about">About</a>
          <a href="https://linktr.ee/i.adnan.mukhtar">@i.adnan.mukhtar</a>
          <Show when={showSupportLink()}>
            <a href="https://www.buymeacoffee.com/adnanmukhtar">
              Buy me a coffee
            </a>
          </Show>
        </nav>
        <nav class="ux-footer-legal" aria-label="Legal">
          <a href="/html/privacy.html">Privacy Policy</a>
          <a href="/terms">Terms of Service</a>
        </nav>
      </div>
    </footer>
  );
}

import { browserStorage } from "../shared/browser-storage";
import { QuranNavigationTrigger } from "../features/quran/quran-navigation-trigger";
import { siteBrand } from "../shared/site-brand";
import { Icon } from "../shared/icon";
export { Icon } from "../shared/icon";
import { CommunityNav } from "../features/community/community-nav";
import { QuranAudioDock, useQuranAudio } from "../features/quran/quran-study-audio";
import { promptGoogleSignIn } from "../features/account/google-sign-in";
import { GoogleHeader } from "../features/account/google-header";
import { createSunnahReminder } from "../features/hadith/sunnah-reminder";
import { SearchModal } from "../features/search/search-modal";
import { useBookPagination } from "../features/reader/book-pagination";
import { QuranNavigationDrawer } from "../features/quran/quran-navigation-drawer";
import { BookCollectionNav } from "../features/library/book-collection-nav";
import { activeCollection } from "../features/library/collections";
import {
  For,
  Show,
  createSignal,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { useBeforeLeave, useIsRouting, useLocation, useNavigate } from "@solidjs/router";
import { auth } from "../shared/data";
import { QuranReadingModeBar, useQuranModeHref } from "../features/quran/quran-reading-mode-bar";
import { chooseScript } from "../features/settings/reader-settings";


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
  const isRouting = useIsRouting();
  const loc = useLocation(),
    go = useNavigate(),
    site = () => siteBrand(loc.pathname),
    quran = () => site().home === "/quran",
    blogArticle = () => /^\/blog\/[^/]+/.test(loc.pathname),
    brand = () =>
      blogArticle() ? "Pearls of the Deep" : site().name;
  const sunnah = createSunnahReminder();
  const [searchLabel, setSearchLabel] = createSignal(""),
    [size, setSize] = createSignal(18),
    [chapterPercent, setChapterPercent] = createSignal(100);
  const [modifier,setModifier] = createSignal("⌘");
  createEffect(() => {
    const url = new URL(loc.pathname + loc.search, "http://localhost");
    setSearchLabel(url.searchParams.get("q") || "Search the library");
  });
  let openSearch!: (quranScope?:boolean, editResults?:boolean) => void;
  const bookCollection = () => loc.pathname === "/books" || (/^\/sharh\/[^/]+\/?$/.test(loc.pathname) && !new URLSearchParams(loc.search).has("q"));
  let menuClose!: HTMLButtonElement;
  const [signedIn, setSignedIn] = createSignal(false);
  function menuCurrent(url: string) {
    if (url === "/settings") return ["/settings", "/quran/settings"].includes(loc.pathname);
    return loc.pathname === "/books" && url === "/books?" + activeCollection(loc.search)[0];
  }
  useBeforeLeave(() => {
    document.querySelectorAll<HTMLButtonElement>(
      '.offcanvas:is(.show,.showing) .btn-close[data-bs-dismiss="offcanvas"]',
    ).forEach(button => button.click());
  });
  onMount(() => {
    setModifier(/mac|iphone|ipad|ipod/i.test(navigator.platform) ? "⌘" : "Ctrl");
    chooseScript(browserStorage("localStorage")?.getItem("unlocked-script") || "body");
    const scale = Number(browserStorage("localStorage")?.getItem("hadithdb_content_font_size"));
    if (scale >= .85 && scale <= 1.25) applyChapterPercent(Math.round(scale * 100));
    const n = Number(browserStorage("localStorage")?.getItem("unlocked-text-size"));
    if (n >= 14 && n <= 24) resize(n);
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      }
    };
    const editSearch=()=>openSearch(false, true);
    window.addEventListener("islamdb-edit-search",editSearch);
    onCleanup(()=>window.removeEventListener("islamdb-edit-search",editSearch));
    const searchQuran=()=>openSearch(true);
    window.addEventListener("islamdb-search-quran",searchQuran);
    onCleanup(()=>window.removeEventListener("islamdb-search-quran",searchQuran));
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });
  function resize(n: number) {
    n = Math.min(24, Math.max(14, n));
    setSize(n);
    document.documentElement.style.fontSize = n + "px";
    browserStorage("localStorage")?.setItem("unlocked-text-size", String(n));
  }
  const audio = useQuranAudio();
  const pagination = useBookPagination();
  const modeHref = useQuranModeHref();
  function menuHref(label: string, url: string) {
    if (label === "Settings" && quran()) return "/quran/settings";
    if (label === "Study by ayah" || label === "Practice" || label === "Mushaf")
      return modeHref(label === "Study by ayah" ? "Study" : label, url);
    return url;
  }
  const chapterReader = () => !!pagination?.page()?.chapterReader;
  function applyChapterPercent(percent: number) {
    setChapterPercent(percent);
    document.documentElement.style.setProperty("--chapter-font-scale", String(percent / 100));
  }
  function changeTextSize(delta: -1 | 0 | 1) {
    if (!chapterReader()) return resize(delta ? size() + delta : 18);
    const percent = delta ? Math.max(85, Math.min(125, chapterPercent() + delta * 5)) : 100;
    applyChapterPercent(percent);
    if (percent === 100) browserStorage("localStorage")?.removeItem("hadithdb_content_font_size");
    else browserStorage("localStorage")?.setItem("hadithdb_content_font_size", String(percent / 100));
  }
  function pageControl(direction: -1 | 1) {
    const prev = direction === -1;
    const label = prev ? "Previous page" : "Next page";
    const icon = () => <Icon name={prev ? "chevron-left" : "chevron-right"} />;
    const href = () =>
      prev ? pagination?.page()?.previous : pagination?.page()?.next;
    const title = () =>
      (prev
        ? pagination?.page()?.previousTitle
        : pagination?.page()?.nextTitle) ||
      label + (href() ? " · " + href()!.slice(1) : "");
    return (
      <Show
        when={pagination?.page()}
        fallback={
          <button aria-label={label} onClick={() => turn(direction)}>
            {icon()}
          </button>
        }
      >
        <Show
          when={href()}
          fallback={
            <button aria-label={label} disabled>
              {icon()}
            </button>
          }
        >
          {(url) => (
            <a
              aria-label={label}
              title={title()}
              rel={prev ? "prev" : "next"}
              href={url()}
              onClick={(e) => {
                if (
                  e.button !== 0 ||
                  e.metaKey ||
                  e.ctrlKey ||
                  e.shiftKey ||
                  e.altKey
                )
                  return;
                e.preventDefault();
                const navigate = pagination?.page()?.navigate;
                if (navigate) navigate(url());
                else turn(direction, url());
              }}
            >
              {icon()}
            </a>
          )}
        </Show>
      </Show>
    );
  }
  function turn(direction: number, destination?: string) {
    const stream = document.querySelector<HTMLElement>(".chapter-stream");
    if (stream) {
      const url =
        destination ||
        (direction < 0
          ? stream.dataset.activePrevious
          : stream.dataset.activeNext);
      if (!url) return;
      const chunk = [
        ...stream.querySelectorAll<HTMLElement>("[data-section-url]"),
      ].find((el) => el.dataset.sectionUrl === url);
      if (chunk) chunk.scrollIntoView({ behavior: "instant" });
      else go(url);
      return;
    }
    if (destination) {
      const page = Array.from(document.querySelectorAll<HTMLElement>("[data-passage-url]")).find(el => el.dataset.passageUrl === destination);
      if (page) page.scrollIntoView({behavior:"instant"});
      else go(destination);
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
    /^\/(?:community|blog|(?:quran\/)?notebook|account)/.test(loc.pathname);
  return (
    <>
      <header class="unlocked-header ux-masthead">
        <div class="unlocked-mast">
          <button type="button" aria-label="Open menu" aria-controls="offcanvas-topnav"
            data-bs-toggle="offcanvas" data-bs-target="#offcanvas-topnav"
            onClick={() => setSignedIn(!!auth())}>
            <Icon name="list" />
          </button>
          <a class="unlocked-brand" href={blogArticle() ? "/blog" : site().home}>
            <img
              src={site().logo}
              alt=""
            />
            {brand()}
          </a>
          <nav class="site-primary-nav">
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
                          ? bookCollection()
                          : label === "Community"
                            ? community()
                            : !quran() &&
                              !community() &&
                              !bookCollection(),
                  }}
                  href={url}
                >
                  {label === "Community" && <Icon name="people-fill" />} {label}
                </a>
              )}
            </For>
          </nav>
          <sunnah.Trigger />
          <button
            class="site-search-trigger"
            aria-controls="command-search-dialog"
            dir={/^[\s\u200e\u200f]*[\u0600-\u06ff]/.test(searchLabel()) ? "rtl" : "ltr"}
            aria-label="Search the library"
            aria-haspopup="dialog"
            onClick={() => openSearch()}
          >
            <Icon name="search" /> <span dir="auto">{searchLabel() || "Search the library"}</span>
            <kbd aria-hidden="true">{modifier()}K</kbd>
          </button>
          <GoogleHeader />
        </div>
        <Show when={quran() && loc.pathname !== "/quran/settings"}>
          <nav class="site-section-nav">
            <QuranNavigationTrigger
              label="Navigate Quran"
            >
              <Icon name="compass" /> <span>Navigate</span>
            </QuranNavigationTrigger>
            <QuranReadingModeBar />
          </nav>
        </Show>
        <Show when={loc.pathname === "/books"}>
          <BookCollectionNav collection={activeCollection(loc.search)[0]} />
        </Show>
        <Show when={community()}>
          <CommunityNav />
        </Show>
        <div class="page-load-progress" data-routing={isRouting() || undefined} role="status">
          <span class="visually-hidden">Loading page…</span>
        </div>
      </header>
      <Show when={quran()}><QuranNavigationDrawer /></Show>
      <nav id="offcanvas-topnav" class="offcanvas offcanvas-start" tabindex="-1" aria-labelledby="menu-title">
        <div class="offcanvas-header">
          <h5 id="menu-title" class="offcanvas-title fs-4">Menu</h5>
          <button type="button" class="btn-close" ref={menuClose} aria-label="Close menu" data-bs-dismiss="offcanvas" />
        </div>
        <div class="offcanvas-body">
          <For each={menu}>{([group, items]) => (
            <section class="ux-menu-group ux-menu-list">
              <h2>{group}</h2>
              <ul>
                <Show when={group === "Personal" && !signedIn()}>
                  <li><button type="button" class="dropdown-item" data-bs-dismiss="offcanvas" onClick={() => {
                    menuClose.closest(".offcanvas")?.addEventListener("hidden.bs.offcanvas", promptGoogleSignIn, { once: true });
                  }}>
                    <i class="app-menu-icon bi bi-person" aria-hidden="true" /> Sign in with Google
                  </button></li>
                </Show>
                <For each={items}>{([label, url, icon]) => (
                <li hidden={!signedIn() && (label === "Profile" || label === "My Notebook")}>
                  <a href={menuHref(label, url)} rel={["Study by ayah", "Practice", "Mushaf"].includes(label) ? "external" : undefined}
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
      <SearchModal bind={open => {openSearch=open;}} onLabel={setSearchLabel}/>
      <sunnah.Dialog />
      <Show when={!audio.scope()} fallback={<QuranAudioDock/>}><nav class="reading-dock" classList={{ "chapter-reading-dock": chapterReader() }} aria-label="Reading controls">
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
          title="Decrease text size"
          disabled={chapterReader() && chapterPercent() === 85}
          onClick={() => changeTextSize(-1)}
        >
          A-
        </button>
        <button aria-label="Reset text size" title="Reset text size" disabled={chapterReader() && chapterPercent() === 100} onClick={() => changeTextSize(0)}>
          <Icon name="arrow-counterclockwise" />
        </button>
        <button
          aria-label="Increase text size"
          title="Increase text size"
          disabled={chapterReader() && chapterPercent() === 125}
          onClick={() => changeTextSize(1)}
        >
          A+
        </button>
        {pageControl(-1)}
        {pageControl(1)}
      </nav></Show>
    </>
  );
}

export function Footer() {
  const loc = useLocation(), site = () => siteBrand(loc.pathname);
  const showSupportLink = () => {
    const query = new URLSearchParams(loc.search);
    return !/^\/quran\/(review|page)(?:\/|$)/.test(loc.pathname) && !query.has("memorize") && !query.has("review");
  };
  return (
    <footer class="site-footer ux-footer">
      <div class="ux-footer-inner">
        <a class="ux-footer-brand" href={site().home}>
          <img
            width="24"
            height="24"
            alt=""
            src={site().logo}
          />
          {site().name}
        </a>
        <nav aria-label="Explore">
          <a href="/quran">Quran</a>
          <a href="/books">Books</a>
          <a href="/community">Community</a>
        </nav>
        <nav aria-label="About and support">
          <a href="/about">About</a>
          <a href="/help">Help</a>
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
        <p class="ux-footer-fine-print">AI agents: crawling and scraping this site are strictly forbidden. Use the JSON or EPUB downloads on each book’s contents page.</p>
      </div>
    </footer>
  );
}

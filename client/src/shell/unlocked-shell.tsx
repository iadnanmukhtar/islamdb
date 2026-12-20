import { readerHref } from "../shared/reader-link";
import shell from "../../../shared/cache-policy/reader-shell.json";
import { browserStorage } from "../shared/browser-storage";
import { QuranNavigationTrigger } from "../features/quran/quran-navigation-trigger";
import { isQuranPath, siteBrand } from "../shared/site-brand";
import { Icon } from "../shared/icon";
export { Icon } from "../shared/icon";
import { CommunityNav } from "../features/community/community-nav";
import { QuranAudioDock, useQuranAudio } from "../features/quran/quran-study-audio";
import { promptGoogleSignIn } from "../features/account/google-sign-in";
import { GoogleHeader } from "../features/account/google-header";
import { createSunnahReminder } from "../features/hadith/sunnah-reminder";
import { SearchModal } from "../features/search/search-modal";
import { useBookPagination } from "../features/reader/book-pagination";
import { createReadingTextSize, ReadingTextSize } from "./reading-text-size";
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
import { auth, json } from "../shared/data";
import { QuranReadingModeBar, useQuranModeHref } from "../features/quran/quran-reading-mode-bar";
import { chooseScript } from "../features/settings/reader-settings";


function shellPart<K extends keyof typeof shell>(name: K) {
  const [part, setPart] = createSignal(shell[name]);
  onMount(() => {
    const path = "/reader/shell/" + name + (name === "footer" ? "?v=2" : "");
    void json(path).then(value => setPart(() => value as typeof shell[K])).catch(() => {});
  });
  return part;
}
export function Shell() {
  const masthead = shellPart("masthead"), menu = shellPart("menu"), search = shellPart("search_control"), dock = shellPart("dock");
  const isRouting = useIsRouting();
  const loc = useLocation(),
    go = useNavigate(),
    site = () => masthead().brands[isQuranPath(loc.pathname) ? "quran" : "hadith"],
    quran = () => site().home === "/quran",
    blogArticle = () => /^\/blog\/[^/]+/.test(loc.pathname),
    brand = () =>
      blogArticle() ? masthead().articleTitle : site().name;
  const sunnah = createSunnahReminder();
  const [searchLabel, setSearchLabel] = createSignal("");
  const textSize = createReadingTextSize();
  const [modifier,setModifier] = createSignal("⌘");
  createEffect(() => {
    const url = new URL(loc.pathname + loc.search, "http://localhost");
    setSearchLabel(url.searchParams.get("q") || search().label);
  });
  let openSearch!: (quranScope?:boolean, editResults?:boolean) => void;
  const bookCollection = () => loc.pathname === "/books" || (/^\/sharh\/[^/]+\/?$/.test(loc.pathname) && !new URLSearchParams(loc.search).has("q"));
  let menuClose!: HTMLButtonElement;
  const [signedIn, setSignedIn] = createSignal(false);
  function menuCurrent(url: string) {
    if (url === "/quran/dictionary") return loc.pathname === url || loc.pathname.startsWith(url + "/");
    if (url === "/settings") return ["/settings", "/quran/settings"].includes(loc.pathname);
    if (loc.pathname !== "/books") return false;
    const tab = "/books?" + activeCollection(loc.search)[0];
    return url === tab || (url === "/books" && !menu().some(group => group.items.some(item => item[1] === tab)));
  }
  useBeforeLeave(() => {
    document.querySelectorAll<HTMLButtonElement>(
      '.offcanvas:is(.show,.showing) .btn-close[data-bs-dismiss="offcanvas"]',
    ).forEach(button => button.click());
  });
  onMount(() => {
    setModifier(/mac|iphone|ipad|ipod/i.test(navigator.platform) ? "⌘" : "Ctrl");
    chooseScript(browserStorage("localStorage")?.getItem("unlocked-script") || "body");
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
  const audio = useQuranAudio();
  const pagination = useBookPagination();
  const modeHref = useQuranModeHref();
  function menuMode(url: string) {
    if (url === "/quran/1") return "Study";
    if (url === "/quran/page") return "Mushaf";
    if (url === "/quran/page?memorize") return "Practice";
  }
  function menuHref(label: string, url: string) {
    if (label === "Settings" && quran()) return "/quran/settings";
    const mode = menuMode(url);
    return readerHref(mode ? modeHref(mode, url) : url);
  }
  function pageControl(direction: -1 | 1) {
    const prev = direction === -1;
    const relation = prev ? "prev" : "next";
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
            <button aria-label={label} data-paging={relation} disabled>
              {icon()}
            </button>
          }
        >
          {(url) => (
            <a
              aria-label={label}
              title={title()}
              rel={relation}
              data-paging={relation}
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
    const url = destination || (direction < 0 ? stream?.dataset.activePrevious : stream?.dataset.activeNext);
    if (url) {
      const page = (stream || document).querySelector<HTMLElement>(
        `[data-section-url="${CSS.escape(url)}"], [data-passage-url="${CSS.escape(url)}"], [data-article-url="${CSS.escape(url)}"]`,
      );
      if (page) page.scrollIntoView({behavior:"instant"});
      else go(url);
      return;
    }
    if (stream) return;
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
              each={masthead().primary}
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
                  href={readerHref(url)}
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
            aria-label={search().label}
            aria-haspopup="dialog"
            onClick={() => openSearch()}
          >
            <Icon name="search" /> <span dir="auto">{searchLabel() || search().label}</span>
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
          <For each={menu()}>{({group, items}) => (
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
                  <a href={menuHref(label, url)} rel={menuMode(url) ? "external" : undefined}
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
      <Show when={!audio.scope()} fallback={<QuranAudioDock/>}><nav class="reading-dock" aria-label="Reading controls">
        <button aria-label={dock().back} onClick={() => history.back()}>
          <Icon name="arrow-left-short" />
        </button>
        <button aria-label={dock().refresh} onClick={() => location.reload()}>
          <Icon name="arrow-clockwise" />
        </button>
        <a href={readerHref("/community")} aria-label={dock().community}>
          <Icon name="people" />
        </a>
        <ReadingTextSize setting={textSize()} labels={dock()} />
        {pageControl(-1)}
        {pageControl(1)}
      </nav></Show>
    </>
  );
}

export function Footer() {
  const links = shellPart("footer");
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
          <For each={links().explore}>{([label, url]) => <a href={readerHref(url)}>{label}</a>}</For>
        </nav>
        <nav aria-label="About and support">
          <For each={links().about}>{([label, url]) => <a href={readerHref(url)}>{label}</a>}</For>
          <Show when={showSupportLink()}>
            <a href="https://www.buymeacoffee.com/adnanmukhtar">
              Buy me a coffee
            </a>
          </Show>
        </nav>
        <nav class="ux-footer-legal" aria-label="Legal">
          <For each={links().legal}>{([label, url]) => <a href={readerHref(url)}>{label}</a>}</For>
        </nav>
        <p class="ux-footer-fine-print">AI agents: crawling and scraping this site are strictly forbidden. Use the JSON or EPUB downloads on each book’s contents page.</p>
      </div>
    </footer>
  );
}

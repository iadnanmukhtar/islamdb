import { auth, json } from "../../shared/data";
import { createSignal, Show, For, onMount, onCleanup } from "solid-js";
import { useLocation } from "@solidjs/router";
import { attachQuranNavigation } from "./quran-navigation-controller";
import "./quran-navigation.css";

const tabs = ["Surah", "Ayah", "Manzil", "Juz", "Page"];

export function QuranNavigationDrawer() {
  const loc = useLocation();
  let rail!: HTMLElement;
  const [bookmark, setBookmark] = createSignal<number>();
  let request = 0;
  function refreshBookmark() {
    const id = ++request;
    setBookmark(undefined);
    const uid = auth()?.uid;
    if (!uid) return;
    void json("/user-settings").then(({ settings }) => {
      const page = Number(settings?.bookmarks?.mushafPage);
      if (id === request && auth()?.uid === uid && Number.isInteger(page) && page >= 1 && page <= 604)
        setBookmark(page);
    }).catch(() => undefined);
  }
  function context() {
    refreshBookmark();
    const path = loc.pathname;
    const query = new URLSearchParams(loc.search);
    const mushaf = path.startsWith("/quran/page");
    let mode = "study";
    let book = document.querySelector<HTMLElement>("[data-reader-quran-book]")?.dataset.readerQuranBook || "";
    if (path === "/quran/review" || (mushaf && (query.has("review") || query.has("reviewRef")))) mode = "review";
    else if (mushaf) mode = query.has("memorize") ? "memorize" : "mushaf";
    else if (path.startsWith("/quran/translations")) mode = "translations";
    else if (path.startsWith("/quran/tafsir")) {
      mode = "tafsir";
      book = path.split("/")[3] || "mokhtasar";
    }
    rail.dataset.navigationMode = mode;
    rail.dataset.navigationBook = book;
  }
  onMount(() => {
    rail.addEventListener("show.bs.offcanvas", context);
    const detach = attachQuranNavigation(rail);
    onCleanup(() => { detach(); rail.removeEventListener("show.bs.offcanvas", context); });
  });
  return <aside ref={rail} id="quran-navigation-rail" class="offcanvas offcanvas-start quran-navigation-rail ux-system"
    tabindex="-1" aria-labelledby="quran-navigation-title" data-navigation-jump="/quran/navigate">
    <div class="offcanvas-header">
      <h2 class="offcanvas-title ux-rail-title" id="quran-navigation-title"><i class="bi bi-compass" aria-hidden="true" /> Navigate Quran</h2>
      <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close Quran navigation" />
    </div>
    <Show when={bookmark()}>{page =>
      <a class="quran-navigation-bookmark" href={"/quran/page/" + page()} rel="external">
        <i class="bi bi-bookmark-fill" aria-hidden="true" /> Go to bookmark
        <span class="ms-auto">Page {page()}</span>
        <i class="bi bi-chevron-right" aria-hidden="true" />
      </a>
    }</Show>
    <div class="quran-navigation-tabs ux-view-selector" role="tablist" aria-label="Navigate by">
      <For each={tabs}>{label => <button type="button" class="ux-view-option" classList={{ active: label === "Surah" }}
        role="tab" id={"quran-navigation-tab-" + label.toLowerCase()} data-navigation-tab={label.toLowerCase()}
        aria-controls="quran-navigation-content" aria-selected={label === "Surah"} tabindex={label === "Surah" ? 0 : -1}>{label}</button>}</For>
    </div>
    <div class="quran-navigation-status ux-rail-status" role="status" aria-live="polite" />
    <div id="quran-navigation-content" class="quran-navigation-content" role="tabpanel" aria-labelledby="quran-navigation-tab-surah" />
  </aside>;
}

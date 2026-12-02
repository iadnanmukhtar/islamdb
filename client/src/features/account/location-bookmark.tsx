import { onSessionReady } from "./google-sign-in";
import { createSignal, Show } from "solid-js";
import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { ReaderSignInPrompt } from "./sign-in-prompt";

type Location = { page: number } | { key: string; metadata: Row } | { id: number; metadata: Row };

// A TOC has many division buttons, all backed by one settings snapshot.
export function createLocationBookmarks(enabled: () => boolean) {
  const [snapshot, setSnapshot] = createSignal<Row>({});
  const [busy, setBusy] = createSignal(false);
  let revision = 0;
  onSessionReady(async () => {
    if (!enabled() || !auth()) return;
    const response = await json("/user-settings").catch(() => null);
    if (!revision && response) setSnapshot(response.settings);
  });
  return function LocationBookmark(p: { location: Location; label: string }) {
    const [prompt, setPrompt] = createSignal(false);
    const [error, setError] = createSignal("");
    const legacyDivision = (settings: Row, target: {id:number; metadata:Row}) =>
      (settings.bookmarks?.headings || []).some((id: number) => Number(id) === target.id) &&
      (target.metadata.ref.startsWith("juz:") || settings.bookmarkMetadata?.headings?.[target.id]?.ref === target.metadata.ref);
    const saved = (settings: Row, target: Location) => "page" in target
      ? Number(settings.bookmarks?.mushafPage) === target.page
      : "key" in target ? !!settings.locationBookmarks?.[target.key]
      : !!settings.locationBookmarks?.[target.metadata.ref] || legacyDivision(settings, target);
    async function toggle() {
      if (!auth()) return setPrompt(true);
      if (busy()) return;
      const target = p.location;
      revision++;
      setBusy(true);
      setError("");
      try {
        const { settings } = await json("/user-settings");
        const bookmarks = { ...settings.bookmarks };
        const remove = saved(settings, target);
        if ("page" in target) bookmarks.mushafPage = remove ? null : target.page;
        else if ("key" in target) {
          const locations = { ...settings.locationBookmarks };
          if (remove) delete locations[target.key];
          else locations[target.key] = target.metadata;
          settings.locationBookmarks = locations;
        } else {
          const locations = { ...settings.locationBookmarks };
          // Fallback manzil numbers can also be real TOC ids. Keep new locations keyed by reference.
          if (remove) delete locations[target.metadata.ref];
          else if (!target.metadata.ref.startsWith("juz:")) locations[target.metadata.ref] = target.metadata;
          settings.locationBookmarks = locations;
          if (target.metadata.ref.startsWith("juz:") || legacyDivision(settings, target)) {
            const ids = new Set<number>((bookmarks.headings || []).map(Number));
            const headings = { ...settings.bookmarkMetadata?.headings };
            if (remove) {
              ids.delete(target.id);
              delete headings[target.id];
            } else {
              ids.add(target.id);
              headings[target.id] = target.metadata;
            }
            bookmarks.headings = [...ids];
            settings.bookmarkMetadata = { ...settings.bookmarkMetadata, headings };
          }
        }
        const result = await json("/user-settings", "PUT", { settings: { ...settings, bookmarks } });
        setSnapshot(result.settings || { ...settings, bookmarks });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    }
    return <>
      <button type="button" class="bookmarks-location-button" aria-label={p.label} title={p.label}
        aria-pressed={saved(snapshot(), p.location)} disabled={busy()} onClick={toggle}>
        <Icon name={saved(snapshot(), p.location) ? "bookmark-fill" : "bookmark"} />
      </button>
      <Show when={prompt()}><ReaderSignInPrompt close={() => setPrompt(false)} reason="to save this bookmark." /></Show>
      <Show when={error()}><span role="status">{error()}</span></Show>
    </>;
  };
}

export function BookBookmark(p: { book: Row; href: string }) {
  const Bookmark = createLocationBookmarks(() => true);
  return <Bookmark label="Bookmark this book" location={{ key:"book:" + p.book.alias, metadata:{
    type:"book", title:p.book.name_en || p.book.shortName_en || p.book.alias,
    titleAr:p.book.name || p.book.shortName, ref:p.book.author_en || p.book.author, url:p.href,
  }}} />;
}

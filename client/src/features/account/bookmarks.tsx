import { verseScriptBody, verseScriptEnding } from "../../../../shared/verse-script";
import { onSessionReady } from "./google-sign-in";
import { PageMetadata } from "../../shared/page-metadata";
import { FeedbackMessage } from "../../shared/feedback-message";
import { PagePending } from "../../shared/page-pending";
import { For, Show, createSignal } from "solid-js";

import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { HadithDetailLink } from "../hadith/hadith-detail-link";

import { loadDrawerNavigation } from "../quran/quran-navigation-data";
import { AyahDialog, type OpenAyahDialog } from "../quran/ayah-dialog";
import { AyahMarker } from "../quran/ayah-marker";
import { plainShareText } from "../hadith/record-share";

const sections = [
  "Books", "Quran pages", "Quran passages", "Tafsir passages", "Tafsir headings", "Surahs",
  "Quran divisions", "Quran headings", "Hadith chapters and sections", "Hadiths",
  "History and Sirah headings", "History and Sirah passages", "Sharḥ", "Introductions", "Community posts", "Articles", "Other bookmarks",
] as const;
type Section = typeof sections[number];

function settingsSection(group: string, m: Row): Section {
  const ref = String(m.ref || "");
  const path = String(m.url || "");
  if (group === "tafsirs") return "Tafsir passages";
  if (group === "headings") {
    if (m.type === "quran-range" || /^(juz|manzil):/i.test(ref)) return "Quran divisions";
    if (m.type === "surah" || /^quran[:/]\d+$/.test(ref)) return "Surahs";
    if (m.type === "quran" || path.startsWith("/quran/")) return "Quran headings";
    return m.type === "sirah" ? "History and Sirah headings" : "Hadith chapters and sections";
  }
  if (m.type === "sirah") return "History and Sirah passages";
  return ["ayah","passage","quran"].includes(m.type) || /^quran:/i.test(ref) || path.startsWith("/quran:")
    ? "Quran passages" : "Hadiths";
}

const locationSections: Record<string, Section> = {
  "quran-range": "Quran divisions", quran: "Quran passages", "tafsir-heading": "Tafsir headings", "canonical-heading": "Hadith chapters and sections",
  book: "Books", intro: "Introductions", article: "Articles", post: "Community posts",
};

const contentSections: Record<string, Section> = {
  sharh: "Sharḥ", "heading-sharh": "Sharḥ", intro: "Introductions",
  tafsir: "Tafsir passages", "tafsir-heading": "Tafsir headings",
};

// Bookmarks saved on either production reader should reopen in this reader.
function readerHref(value?: string) {
  if (!value) return;
  try {
    const url = new URL(value, window.location.origin);
    if (![window.location.origin, "https://hadithunlocked.com", "https://quran.islamunlocked.com"].includes(url.origin)) return;
    if (url.pathname.startsWith("//")) return;
    return url.pathname + url.search + url.hash;
  } catch { return; }
}

type Bookmark = {
  group: string;
  key: string;
  url?: string;
  label: string;
  arabic?: string;
  reference?: string;
  body?: string;
  bodyAr?: string;
  verse?: string;
  section: Section;
};
export function Bookmarks() {
  let openAyah!: OpenAyahDialog;
  const [items, setItems] = createSignal<Bookmark[]>(),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  async function refresh() {
    setError("");
    if (!auth()) {
      setItems([]);
      return;
    }
    const [{ settings }, content] = await Promise.all([
      json("/user-settings"),
      json("/content-items/bookmarks"),
    ]);
    const marks = settings.bookmarks || {},
      metadata: Row = structuredClone(settings.bookmarkMetadata || {});
    for (const [group, field] of [
      ["hadiths", "hadithIds"],
      ["headings", "headingIds"],
      ["tafsirs", "tafsirRefs"],
    ]) {
      const missing = (marks[group] || []).filter(
        (id: string) => {
          const m = metadata[group]?.[id];
          return !m?.url || !m.title || (group === "hadiths" && /^quran:\d+:\d+$/.test(m.ref) && !m.bodyAr);
        },
      );
      for (let i = 0; i < missing.length; i += 100) {
        const result = await json("/bookmarks/metadata", "POST", {
          [field]: missing.slice(i, i + 100),
        }).catch(() => ({}));
        metadata[group] ||= {};
        for (const [key, details] of Object.entries<Row>(result[group] || {})) {
          metadata[group][key] = { ...details, ...metadata[group][key] };
        }
      }
    }
    const list: Bookmark[] = [];
    if (marks.mushafPage)
      list.push({
        group: "mushafPage",
        key: String(marks.mushafPage),
        label: "Page " + marks.mushafPage,
        url: "/quran/page/" + marks.mushafPage,
        section: "Quran pages",
      });
    for (const group of ["hadiths", "headings", "tafsirs"]) {
      const ids = [...new Set<string>((marks[group] || []).map(String))];
      ids.sort((a, b) => group === "tafsirs" ? a.localeCompare(b) : Number(b) - Number(a));
      for (const key of ids) {
        const m = metadata[group]?.[key] || {};
        const section = settingsSection(group, m);
        list.push({
          group, key, section, url: readerHref(m.url),
          label: m.title || m.ref || key, arabic: m.titleAr || m.title_ar,
          reference: m.startRef || m.range || m.ref, body: m.body, bodyAr: m.bodyAr,
        });
      }
    }
    for (const [key, m] of Object.entries<Row>(settings.locationBookmarks || {})) {
      list.push({
        group: "locations", key, url: readerHref(m.url), label: m.title || key,
        arabic: m.titleAr, reference: m.startRef || m.ref, body: m.body, bodyAr: m.bodyAr,
        section: locationSections[m.type] || "Other bookmarks",
      });
    }
    for (const item of content.items || []) {
      const [kind, ...reference] = String(item.source_key || "").split(":");
      const url = readerHref(item.url);
      list.push({
        group: "content", key: String(item.id), url,
        label: item.title || url || "Saved item",
        reference: kind.startsWith("tafsir") ? reference.join(":") : url?.split("#")[0].slice(1),
        section: contentSections[kind] || "Other bookmarks",
      });
    }
    const [navigation, history] = await Promise.all([
      list.some(item => item.section === "Quran passages") ? loadDrawerNavigation().catch(() => undefined) : undefined,
      list.some(item => ["Hadiths", "Hadith chapters and sections"].includes(item.section))
        ? json("/catalog/history").catch(() => undefined) : undefined,
    ]);
    const historyAliases = new Set(history?.books?.map((book: Row) => book.alias));
    for (const item of list) {
      if (historyAliases.has(item.url?.slice(1).split(/[:/]/)[0])) {
        if (item.section === "Hadiths") item.section = "History and Sirah passages";
        if (item.section === "Hadith chapters and sections") item.section = "History and Sirah headings";
      }
      if (item.section !== "Quran passages") continue;
      const match = (item.reference || item.url || "").match(/(?:^|quran:)(\d+):(\d+)(-\d+)?$/);
      if (!match) continue;
      const name = navigation?.surahs.find(s => s.num === Number(match[1]))?.name || "Quran";
      const ref = match[1] + ":" + match[2] + (match[3] || "");
      item.label = name + " " + ref;
      item.reference = undefined;
      if (!match[3] && item.group === "hadiths") item.verse = ref;
      item.body = plainShareText(item.body);
    }
    setItems(list);
  }
  onSessionReady(() => refresh().catch((e) => setError(e.message)));
  async function remove(item?: Bookmark) {
    if (busy()) return;
    setBusy(true);
    try {
      if (!item || item.group !== "content") {
        const { settings } = await json("/user-settings");
        const bookmarks = { ...settings.bookmarks },
          metadata = { ...settings.bookmarkMetadata };
        const locations = { ...settings.locationBookmarks };
        if (item) {
          if (item.group === "locations") delete locations[item.key];
          else if (item.group === "mushafPage") {
            if (String(bookmarks.mushafPage) === item.key) bookmarks.mushafPage = null;
          }
          else {
            bookmarks[item.group] = (bookmarks[item.group] || []).filter(
              (v: unknown) => String(v) !== item.key,
            );
            metadata[item.group] = { ...metadata[item.group] };
            delete metadata[item.group][item.key];
          }
        }
        await json("/user-settings", "PUT", {
          settings: {
            ...settings,
            bookmarks: item ? bookmarks : {},
            locationBookmarks: item ? locations : {},
            bookmarkMetadata: item ? metadata : {},
          },
        });
      }
      if (!item) await json("/content-items/bookmarks", "DELETE");
      else if (item.group === "content")
        await json("/content-items/" + item.key + "/bookmark", "PUT", {
          enabled: false,
        });
      await refresh();
    } catch (e) {
      await refresh().catch(() => {});
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main class="bookmarks-page ui-narrow-page ux-system">
      <PageMetadata title="Bookmarks" description="View and manage your saved Quran passages, tafsir passages, hadith, and reading locations." robots="noindex,follow" />
      <header class="ux-page-heading bookmarks-header">
        <div><h1 class="ux-page-title">Bookmarks</h1>
          <p>Your saved reading positions, passages and commentary.</p></div>
        <Show when={items()?.length}>
          <button class="ux-text-action" disabled={busy()} onClick={() => remove()}>
            Clear all
          </button>
        </Show>
      </header>
      <For each={sections}>{section => {
        const rows = () => items()?.filter(item => item.section === section) || [];
        return <Show when={rows().length}><section class="bookmarks-section">
          <header class="bookmarks-section-heading">
            <h2 class="ux-section-title">{section}</h2><small>{rows().length} saved</small>
          </header>
          <ul class="bookmarks-list"><For each={rows()}>{item =>
            <li class="bookmarks-entry">
              <button class="bookmarks-remove" disabled={busy()} aria-label={"Remove " + item.label}
                title="Remove bookmark" onClick={() => remove(item)}><Icon name="bookmark-fill" /></button>
              <div class="bookmarks-content">
                <h3><Show when={item.url} fallback={item.label}>{url => <a href={url()}>{item.label}</a>}</Show>
                  <Show when={section === "Hadiths" && item.url}> <HadithDetailLink href={item.url!} /></Show>
                </h3>
                <Show when={item.arabic}><div lang="ar" dir="rtl">{item.arabic}</div></Show>
                <Show when={item.reference && item.reference !== item.label}><small>{item.reference}</small></Show>
                <Show when={item.bodyAr}><p dir="rtl" lang="ar" class="bookmarks-ayah">{item.verse ? verseScriptBody(item.bodyAr!) : item.bodyAr}{" "}
                  <Show when={item.verse}>{verse => <AyahMarker reference={verse()} verseId={Number(item.key)}
                    ending={verseScriptEnding(Number(verse().split(":")[1]))}
                    href={item.url || "/quran:" + verse()} openDialog={(ref, view) => openAyah(ref, view)} />}</Show>
                </p></Show>
                <Show when={item.body}><p>{item.body}</p></Show>
              </div>
            </li>}</For></ul>
        </section></Show>;
      }}</For>
      <Show when={items()?.find(item => item.verse)}>{first =>
        <AyahDialog markerOnly refNum={first().verse!} bindOpen={open => { openAyah = open; }}
          references={items()?.flatMap(item => item.verse ? [item.verse] : [])} />
      }</Show>
      <Show when={items() === undefined && !error()}><PagePending /></Show>
      <FeedbackMessage error message={error()} retry={() => refresh().catch(e => setError(e.message))} />
      <FeedbackMessage message={!error() && items()?.length === 0 ? "You have not bookmarked any content yet." : undefined} />
    </main>
  );
}

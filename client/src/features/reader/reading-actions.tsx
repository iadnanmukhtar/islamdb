import { ShuruhButton } from "../hadith/shuruh";
import { onSessionReady } from "../account/google-sign-in";
import { ReaderDiscussion } from "../discussion/reader-discussion";
import { IconButton } from "../../shared/icon-button";
import { HadithDetailLink } from "../hadith/hadith-detail-link";
import { ReaderSignInPrompt } from "../account/sign-in-prompt";
import { ReminderNote } from "./reading-note";
import { RecordShare } from "../hadith/record-share";
import { QuranShare } from "../quran/quran-share";
import {
  type JSX,
  createSignal,
  createEffect,
  on,
  createResource,
  onCleanup,
  Show,
} from "solid-js";
import { useLocation } from "@solidjs/router";
import { auth, json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
export function ReadingActions(p: {
  item: Row;
  shareItem?: () => Promise<Row>;
  book: Row;
  full?: boolean;
  embedded?: boolean;
  chapter?: boolean;
  linkedPassage?: boolean;
  reminder?: boolean;
  contentsReminder?: boolean;
  context?: Row[];
  renderPassage?: (toolbar: () => JSX.Element) => JSX.Element;
  headingUrl?: string;
  headingOnly?: boolean;
  bookmarkLocation?: {key: string; title: string; type?: string};
  detailHref?: string;
  quranTranslation?: string;
  ayahDiscussion?: boolean;
  ayahHero?: { range?: string; play?: () => void; study: () => JSX.Element };
  quranPassage?: {reference:string; firstAyahId:number};
}) {
  const [signed, setSigned] = createSignal(false),
    [open, setOpen] = createSignal(false),
    [sharing, setSharing] = createSignal(false),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [bookmarkSettings, setBookmarkSettings] = createSignal<Row>(),
    [liked, setLiked] = createSignal(false),
    [count, setCount] = createSignal(0),
    [prompt, setPrompt] = createSignal(false);

  const [noteOpen,setNoteOpen] = createSignal(false);
  const [reflectionCount,setReflectionCount] = createSignal<number>();
  const displayedReflections = () => reflectionCount() ?? p.item.commented ?? 0;
  const reportActions = () => p.reminder || p.full;

  const headingDiscussion = () => !!p.headingUrl && !p.headingOnly && !p.quranPassage && !p.ayahDiscussion;
  const ayah = () => p.book.alias === "quran";
  const heroRange = () => p.ayahHero?.range;
  const bookmarkLabel = () => p.quranPassage || heroRange() ? "Bookmark this Quran passage" : p.headingUrl && ayah() && p.item.level === 1 ? "Bookmark this surah" : p.headingUrl ? "Bookmark this " + ({1:"chapter",2:"section",3:"subsection"}[Number(p.item.level)] || "section") : p.book.type === "sirah" ? "Bookmark this passage" : ayah() ? "Bookmark this ayah" : "Bookmark this hadith";
  const group = () => (p.headingUrl && !p.quranPassage ? "headings" : "hadiths"),
    kind = () => (p.headingUrl ? "toc" : "hadith");
  const ref = () =>
      (heroRange() && "quran:" + heroRange()) || p.headingUrl?.replace(/^\//, "") ||
      p.book.alias + ":" + (p.item.displayNumber || p.item.num),
    id = () => Number(p.item.id);
  let root!: HTMLDivElement;
  const [visible, setVisible] = createSignal(false);
  const route = useLocation();
  createEffect(on(
    () => route.hash === "#comments" && (p.ayahDiscussion || ((p.linkedPassage || p.full) && route.pathname === "/" + ref())),
    (targeted) => {
      if (!targeted) return;
      if (auth()) showDiscussion(true);
      else signInPrompt();
    },
  ));
  onSessionReady(() => {
    setSigned(!!auth());
    if (!auth()) return;
    const syncBookmarks = (e: Event) => setBookmarkSettings((e as CustomEvent<Row>).detail);
    window.addEventListener("islamdb-reader-bookmarks", syncBookmarks);
    onCleanup(() => window.removeEventListener("islamdb-reader-bookmarks", syncBookmarks));
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    observer.observe(reportActions() ? root.querySelector(".discussion-disclosure") || root : root);
    onCleanup(() => observer.disconnect());
  });
  const [status] = createResource(
    () => signed() && visible() && id(),
    async (value) => {
      const [likes, settings] = await Promise.all([
        p.item.locationKey ? {liked:false,likes:0} : json("/likes/" + value + "?type=" + kind()).catch(() => ({
          likes: p.item.likes,
          liked: false,
        })),
        json("/user-settings").catch(() => ({ settings: {} })),
      ]);
      return { value, likes, settings };
    },
  );
  const loadedStatus = () => status.state === "ready" ? status() : undefined;
  function signInPrompt() {
    setPrompt(true);
  }
  function allowed() {
    if (signed()) return true;
    signInPrompt();
    return false;
  }
  async function run(f: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    setMessage("");
    try {
      await f();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const [likeChange, setLikeChange] = createSignal<number>();
  const bookmarkId = () => p.quranPassage?.firstAyahId || id();
  const bookmarkRef = () => p.quranPassage ? "quran:" + p.quranPassage.reference : ref();
  const range = () => heroRange() || p.quranPassage?.reference.includes("-");
  function isSaved(settings: Row) {
    if (p.bookmarkLocation) return !!settings.locationBookmarks?.[p.bookmarkLocation.key];
    const containsId = (settings.bookmarks?.[group()] || []).some((id: number) => Number(id) === bookmarkId());
    const legacyRef = settings.bookmarkMetadata?.[group()]?.[bookmarkId()]?.ref;
    if (range()) return !!settings.locationBookmarks?.[bookmarkRef()] || (containsId && legacyRef === bookmarkRef());
    return containsId && !(ayah() && group() === "hadiths" && /^quran:\d+:\d+-/.test(legacyRef || ""));
  }
  const bookmarked = () => isSaved(bookmarkSettings() || loadedStatus()?.settings.settings || {});
  const isLiked = () =>
    likeChange() === id() ? liked() : loadedStatus()?.likes.liked || false;
  async function bookmark() {
    if (!allowed()) return;
    await run(async () => {
      const { settings } = await json("/user-settings");
      const previous = settings.bookmarks || {};
      const ids = new Set<number>((previous[group()] || []).map(Number));
      const metadata = { ...settings.bookmarkMetadata?.[group()] };
      const locations = { ...settings.locationBookmarks };
      const key = bookmarkId(), reference = bookmarkRef();
      const entry = {
        type: ayah() ? (group() === "headings" && Number(p.item.level) === 1 ? "surah" : "quran") : p.book.type,
        ref: reference, url: "/" + reference,
        title: p.item.title_en || reference, titleAr: p.item.title || "",
      };
      const remove = isSaved(settings);
      // Older readers stored a whole range under its first ayah. Preserve it when saving that ayah separately.
      const legacy = metadata[key];
      if (ayah() && group() === "hadiths" && ids.has(key) && /^quran:\d+:\d+-/.test(legacy?.ref || "")) {
        locations[legacy.ref] = legacy;
        delete metadata[key];
        ids.delete(key);
      }
      if (p.bookmarkLocation) {
        if (remove) delete locations[p.bookmarkLocation.key];
        else locations[p.bookmarkLocation.key] = { ...entry, type:p.bookmarkLocation.type || "tafsir-heading", title:p.bookmarkLocation.title };
      } else if (range()) {
        if (remove) delete locations[reference];
        else locations[reference] = entry;
      } else if (remove) {
        ids.delete(key);
        delete metadata[key];
      } else {
        ids.add(key);
        metadata[key] = entry;
      }
      const updated = {
        ...settings, locationBookmarks: locations, bookmarks: { ...previous, [group()]: [...ids] },
        bookmarkMetadata: { ...settings.bookmarkMetadata, [group()]: metadata },
      };
      const result = await json("/user-settings", "PUT", { settings: updated });
      window.dispatchEvent(new CustomEvent("islamdb-reader-bookmarks", { detail: result.settings || updated }));
    });
  }
  async function like() {
    if (!allowed()) return;
    await run(async () => {
      const r = await json("/likes/" + id(), "POST", {
        type: kind(),
        action: isLiked() ? "unlike" : "like",
      });
      setLiked(r.liked);
      setCount(r.likes);
      setLikeChange(id());
    });
  }
  function showDiscussion(followFragment = false) {
    const disclosure = root?.querySelector<HTMLDetailsElement>(":scope > .discussion-disclosure");
    if (disclosure) {
      disclosure.open = true;
      if (followFragment) disclosure.scrollIntoView({block: "center"});
    } else setOpen(true);
  }
  function reflect() {
    if (allowed()) showDiscussion();
  }
  const [shareRecord, {refetch:retryShare}] = createResource(
    () => sharing() && !ayah() && p.shareItem,
    resolve => resolve().then(item => ({item})).catch(() => ({item:undefined})),
  );
  const toolbar = () => (
      <div class="reading-action-bar">
        <IconButton icon={bookmarked() ? "bookmark-fill" : "bookmark"} label={bookmarkLabel()}
          aria-pressed={bookmarked()}
          disabled={busy()}
          onClick={bookmark} />
        <Show when={!p.contentsReminder || !p.headingUrl}><Show when={p.ayahHero || reportActions() || p.headingOnly || p.quranPassage || ["hadith", "sirah"].includes(p.book.type)} fallback={<a
          href={"/notebook?cite=" + encodeURIComponent("/" + ref())}
          title="Add note"
          aria-label="Add note"
        >
          <Icon name="journal-text" />
        </a>}><IconButton icon="sticky" label="Add note"  onClick={()=>{if(allowed())setNoteOpen(true)}} /></Show></Show>
        <Show when={!p.headingOnly}>
        <Show when={!heroRange()}><IconButton icon={isLiked() ? "heart-fill" : "heart"} title="Like"
          label={p.quranPassage ? "Like this Quran passage" : p.contentsReminder && p.headingUrl ? "Like this " + (p.item.level===1 ? "chapter" : "section") : p.book.type === "sirah" ? "Like this passage" : ayah() ? "Like this ayah" : reportActions() ? "Like this hadith" : "Like"}
          aria-pressed={isLiked()}
          disabled={busy()}
          onClick={like}
          count={likeChange() === id() ? count() : (loadedStatus()?.likes.likes ?? p.item.likes ?? 0)} /></Show>
        <Show when={p.ayahHero?.play}>{play => <IconButton icon="play-fill" label={heroRange() ? "Play selected passage" : "Play selected ayah"} onClick={play()}><span class="ayah-action-label">Play</span></IconButton>}</Show>
        <Show when={!heroRange()}><Show when={p.chapter || reportActions()} fallback={<IconButton icon={p.ayahHero ? "chat-right-text" : "chat-left-text"} id={p.linkedPassage ? "comments" : undefined} title="Reflections" label={ayah() ? "View reflections" : "Reflections"} onClick={reflect} count={displayedReflections()} />}>
          <a id={p.linkedPassage ? "comments" : undefined} aria-label="View reflections" data-action-count={displayedReflections()} title="View reflections" href={"/"+ref()+"#comments"} onClick={e=>{
            if (!allowed()) e.preventDefault();
            else if (p.linkedPassage || p.full) { e.preventDefault(); showDiscussion(); }
          }}><Icon name="chat-right-text"/> <span>{displayedReflections()}</span></a>
        </Show></Show>
        </Show>
        {p.ayahHero?.study()}
        <Show when={p.chapter && !p.headingUrl && p.book.type === "hadith"}>
          <ShuruhButton compact entries={p.item.explanations} reference={p.book.shortName_en + " " + (p.item.displayNumber || p.item.num)} />
        </Show>
        <Show when={p.detailHref}>{href => <HadithDetailLink href={href()} />}</Show>
        <Show when={p.reminder}><a title="Share" aria-label="Share" href={"#H"+id()} onClick={e=>{e.preventDefault();setSharing(true)}}><Icon name="share"/></a></Show>
        <Show when={!p.reminder && (!p.headingUrl || p.quranPassage)}>
          <IconButton icon="share" title={p.quranPassage ? undefined : "Share"}
            label={p.quranPassage ? "Share this Quran passage" : heroRange() || p.book.type === "sirah" ? "Share this passage" : ayah() ? "Share selected ayah" : "Share"}
            onClick={() => setSharing(!sharing())}><Show when={p.ayahHero}><span class="ayah-action-label">Share</span></Show></IconButton>
        </Show>
      </div>
  );
  return (
    <div class="reading-actions" data-guest={(reportActions() || p.chapter || p.headingOnly) && !signed() ? "" : undefined} ref={root}>
      {p.renderPassage ? p.renderPassage(toolbar) : toolbar()}
      <Show when={p.ayahDiscussion}><ReaderDiscussion id={id()} label="Reflect on this ayah"
        elementId="comments" count={displayedReflections()} onCount={setReflectionCount}
        signed={signed()} requireSignIn={signInPrompt} citation={"[Quran "+p.item.num+"](/"+ref()+")"}/></Show>
      <Show when={p.quranPassage}><ReaderDiscussion heading id={id()} label="Reflect on this Quranic passage"
        elementId={"study-reflections-"+id()} count={displayedReflections()} onCount={setReflectionCount}
        signed={signed()} requireSignIn={signInPrompt} citation={"[Quran "+p.quranPassage!.reference+"]("+p.headingUrl+")"}/></Show>
      <Show when={reportActions() && !p.contentsReminder && !p.embedded && !headingDiscussion()}><ReaderDiscussion detailPage={p.full} id={id()} count={displayedReflections()} onCount={setReflectionCount} signed={signed()} requireSignIn={signInPrompt}/></Show>
      <Show when={noteOpen()}><ReminderNote id={id()} reference={p.headingOnly || p.quranPassage ? p.item.title_en || ref() : ref()} source={heroRange() ? { key: ref(), url: "/" + ref() } : p.headingOnly || p.quranPassage ? { key: p.item.locationKey || "heading:" + id(), url: "/" + ref() } : undefined} close={()=>setNoteOpen(false)}/></Show>
      <Show when={headingDiscussion()}>
        <ReaderDiscussion heading id={id()} elementId={p.full ? "comments" : "reader-reflections-" + id()}
          label={p.contentsReminder ? "Reflect on this " + (p.item.level === 1 ? "chapter" : "section") : "Reflect on this item"}
          count={displayedReflections()} onCount={setReflectionCount} signed={signed()} requireSignIn={signInPrompt}/>
      </Show>
      <Show when={prompt()}>
        <ReaderSignInPrompt close={() => setPrompt(false)}/>
      </Show>
      <Show when={ayah()} fallback={<Show when={!p.shareItem || shareRecord()?.item} fallback={<Show when={sharing()}><p role="status">{shareRecord.loading ? "Loading share text…" : <button onClick={() => retryShare()}>Retry loading share text</button>}</p></Show>}><RecordShare open={sharing()} close={()=>setSharing(false)} book={p.book} item={shareRecord()?.item || p.item} context={p.context}
        bookReading={!!p.contentsReminder || (!!p.renderPassage && !reportActions())}/></Show>}>
        <QuranShare alias={p.quranTranslation} reference={p.quranPassage?.reference || heroRange() || p.item.num}
          item={p.quranPassage ? undefined : p.item} open={sharing()} close={()=>setSharing(false)}/>
      </Show>
      <Show when={open() && !headingDiscussion() && !p.ayahDiscussion && !p.quranPassage && !(reportActions() && !p.contentsReminder && !p.embedded)}>
        <ReaderDiscussion initiallyOpen id={id()} heading={!!p.headingUrl} elementId={"reader-reflections-" + id()}
          label={ayah() ? "Reflect on this ayah" : p.book.type === "sirah" ? "Reflect on this passage" : undefined}
          count={displayedReflections()} onCount={setReflectionCount} signed={signed()} requireSignIn={signInPrompt}/>
      </Show>
      <Show when={message()}>
        <p role="status">{message()}</p>
      </Show>
    </div>
  );
}

import { createMemo, createSignal, For, onCleanup, onMount, Show, Suspense } from "solid-js";
import { Portal } from "solid-js/web";
import { load, type Row } from "../../shared/data";
import { DialogHeading } from "../../shared/dialog-heading";
import { Icon } from "../../shared/icon";
import { IconButton } from "../../shared/icon-button";
import { FeedbackMessage } from "../../shared/feedback-message";
import { ActionMenu } from "../admin/action-menu";
import { RecordAction } from "../admin/record-action";
import { InlineText } from "../admin/inline-text";
import { ContentEditor } from "../admin/content-editor";
import { readerResource } from "../admin/reader-refresh";
import { CommentaryBookSwitcher } from "../reader/commentary-book-switcher";
import type { ColumnLanguage } from "./language-columns";
import "./shuruh.css";
import { SharhLanguageColumns, type SharhLanguageSelection } from "../sharh/sharh-language-columns";
import { ContentShare } from "./content-share";
import { PassageText } from "../reader/passage-text";
import { ExplanationActions } from "./explanation-actions";

function ExplanationBody(p: {
  entryId:unknown; heading?:boolean; lang: string;
  body: string; rendered?: string;
  id: string;
  expanded: boolean;
  full?: boolean;
  toggle: () => void;
  controls: string;
}) {
  let content!: HTMLDivElement;
  const [long, setLong] = createSignal(false);
  onMount(() => {
    if (p.full) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      // Showing the disclosure resizes the reader section, which also observes its size.
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        if (!p.expanded) setLong(content.scrollHeight > content.clientHeight + 1);
      });
    });
    observer.observe(content);
    onCleanup(() => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    });
  });
  const ar = p.lang === "ar";
  return (
    <div dir={ar ? "rtl" : "ltr"} lang={p.lang}>
      <div
        ref={content}
        id={p.id}
        class="reminder-explanation-body"
        classList={{ expanded: p.expanded }}
      >
        <InlineText block kind={p.heading?"headingSharh":"sharh"} id={p.entryId} field={ar?"text":"text_en"}><PassageText prefix={p.id} lang={p.lang} body={p.body} rendered={p.rendered} /></InlineText>
      </div>
      <Show when={!p.full && (long() || p.expanded)}>
        <button
          type="button"
          class="hadith-explanation-toggle ui-disclosure-summary"
          aria-controls={p.controls}
          aria-expanded={p.expanded}
          onClick={event => {
            const button = event.currentTarget;
            const collapsing = p.expanded;
            p.toggle();
            if (collapsing && button.isConnected && button.getBoundingClientRect().top < 0)
              button.scrollIntoView({ block: "center", behavior: "instant" });
          }}
        >
          {ar
            ? p.expanded ? "عرض أقل" : "عرض المزيد"
            : p.expanded ? "Show less" : "Read more"}
        </button>
      </Show>
    </div>
  );
}

export function Explanation(p: { entry: Row; href?: string; heading?: boolean; full?: boolean; selection?: SharhLanguageSelection }) {
  const [expanded, setExpanded] = createSignal(false);
  const anchor = () => (p.heading ? "note-heading-sharh-" : "note-sharh-") + p.entry.id;
  const bodyId = (lang: string) => (p.heading ? "heading-sharh-" : "reminder-sharh-") + p.entry.id + "-" + lang;
  return (
    <article class="reminder-explanation" classList={{ "reader-commentary": !!p.selection }} id={anchor()}>
      <ActionMenu label="Explanation actions" edge>
      <ContentEditor kind={p.heading ? "headingSharh" : "sharh"} id={p.entry.id}/><RecordAction kind={p.heading?"headingSharh":"sharh"} id={p.entry.id} op={p.heading?"hdith_toc_sharh.revise":"hdith_sharh.revise"} label="Revise explanation" icon="arrow-repeat"/>
      <RecordAction kind={p.heading ? "headingSharh" : "sharh"} id={p.entry.id} op={p.heading ? "hdith_toc_sharh.delete" : "hdith_sharh.delete"} icon="trash" label="Remove explanation"/>
      <ContentEditor kind={p.heading ? "headingSharh" : "sharh"} id={p.entry.id} action={p.heading ? "hdith_toc_sharh.title" : "hdith_sharh.title"} icon="link-45deg" actionLabel="Change explanation source"/>
      <ContentEditor kind="book" id={p.entry.sourceBookId} label="explanation book metadata"/>
      </ActionMenu>
      <header>
        <div class="passage-heading">
          <span class="hadith-explanation-title">
            <Show when={p.href}>
              <a
                class="reminder-explanation-link"
                href={p.href}
                aria-label={"Read full explanation: " + (p.entry.shortName_en || p.entry.shortName)}
              >
                <Icon name="arrows-fullscreen" />
              </a>
            </Show>
            <a href={p.href} lang={p.entry.shortName_en ? "en" : "ar"} dir="auto">
              {p.entry.shortName_en || p.entry.shortName}
            </a>
          </span>
          <Show when={p.entry.shortName_en && p.entry.shortName}>
            <span dir="rtl" class="hadith-explanation-title-ar">
              <a href={p.href} lang="ar">{p.entry.shortName}</a>
            </span>
          </Show>
        </div>
      </header>
      <SharhLanguageColumns id={anchor() + "-columns"} english={p.entry.text_en} arabic={p.entry.text}
        selection={p.selection} render={(lang, visible) => (
          <ExplanationBody entryId={p.entry.id} heading={p.heading} lang={lang} rendered={p.entry.rendered?.[lang === "en" ? "text_en" : "text"]} body={lang === "en" ? p.entry.text_en : p.entry.text}
            id={bodyId(lang)} controls={visible().map(bodyId).join(" ")}
            full={p.full} expanded={p.full || expanded()} toggle={() => setExpanded(!expanded())} />
        )} />
      <Show when={p.heading}><div class="reading-action-bar"><ContentShare sourceKey={"heading-sharh:" + p.entry.id} body={p.entry.text_en || p.entry.text}/></div></Show>
      <Show when={!p.heading}><Suspense><ExplanationActions entryId={p.entry.id} text={p.entry.text_en || p.entry.text}/></Suspense></Show>
    </article>
  );
}

const familiarNames: Record<string, string> = {
  "Ibn Hajar al-Asqalani": "Ibn Hajar",
  "Badr al-Din al-Ayni": "al-Ayni",
  "Muhammad Ibn Uthaymin": "Ibn Uthaymin",
};
function author(entry: Row) {
  const name = entry.authorShortName_en?.trim();
  return familiarNames[name] || name || entry.authorShortName ||
    (entry.shortName_en === "Annotations to the al-Arnaut edition of Al-Adhkar" ? "al-Arnaut edition" : entry.shortName_en || entry.shortName || entry.alias);
}
const languages = (entry: Row) => [
  (Number(entry.hasEnglish) || entry.text_en?.trim()) && "EN",
  (Number(entry.hasArabic) || entry.text?.trim()) && "AR",
].filter(Boolean).join(" · ");

export function ShuruhReader(p: { entries: Row[]; heading?: boolean; modal?: boolean; bookAlias?: string }) {
  const [id, setId] = createSignal<string>();
  const [mobile, setMobile] = createSignal(false);
  const [preference, setPreference] = createSignal<ColumnLanguage | "both">();
  const changeLanguage = (lang?: ColumnLanguage) => setPreference(lang || "both");
  const [bar, setBar] = createSignal<HTMLElement>();
  let root!: HTMLDivElement;
  // Heading and hadith IDs are allocated in separate tables. A book picker
  // has one sample per work, so identify it by work instead of sample ID.
  const key = (entry: Row) => p.bookAlias ? entry.alias : String(entry.id);
  const current = () => p.entries.find(entry => key(entry) === id()) || p.entries[0];
  const only = () => {
    const choice = preference();
    return choice === "both" ? undefined : choice || (mobile() ? "en" : undefined);
  };
  const selection = { only, onChange: changeLanguage, externalControls: mobile };
  const choices = createMemo(() => p.entries.map(entry => {
    const label = author(entry);
    const repeated = p.entries.filter(other => author(other) === label);
    const title = entry.shortName_en || entry.shortName;
    const duplicate = repeated.filter(other => other.alias === entry.alias);
    return {
      alias: key(entry),
      label: label + (repeated.length > 1 && title && label !== title ? " · " + title : "") +
        (duplicate.length > 1 ? " (" + (duplicate.indexOf(entry) + 1) + ")" : ""),
      href: entry.href || "#note-sharh-" + entry.id,
      author: entry.authorShortName_en, authorAr: entry.authorShortName,
      arabic: entry.shortName, search: [entry.alias, title].join(" "), languages: languages(entry),
    };
  }));
  onMount(() => {
    const screen = matchMedia("(max-width: 767px)");
    const resize = () => setMobile(screen.matches);
    resize();
    screen.addEventListener("change", resize);
    onCleanup(() => screen.removeEventListener("change", resize));
    if (p.modal) return;
    setBar(document.querySelector<HTMLElement>(".reader-section-nav") || undefined);
    const follow = () => {
      const target = location.hash.match(/^#note-sharh-(\d+)$/)?.[1];
      if (!target || !p.entries.some(row => String(row.id) === target)) return;
      setId(target);
      requestAnimationFrame(() => root.scrollIntoView({ block: "start", behavior: "instant" }));
    };
    follow();
    window.addEventListener("hashchange", follow);
    onCleanup(() => window.removeEventListener("hashchange", follow));
  });
  function select(key: string) {
    setId(key);
    if (p.modal) root.scrollTop = 0;
    else if (root.getBoundingClientRect().top < (bar()?.getBoundingClientRect().bottom || 0))
      root.scrollIntoView({ block: "start", behavior: "instant" });
  }
  return <div ref={root} class="shuruh-reader">
    <Show when={current()}>
      <CommentaryBookSwitcher authorPicker headingsBar={bar()} choices={choices()} alias={key(current())}
        title={choices().find(choice => choice.alias === key(current()))?.label || author(current())}
        passage={current().href || key(current())} onSelect={choice => select(choice.alias)}
        tools={<Show when={languages(current()) === "EN · AR"} fallback={
          <span class="shuruh-languages">{languages(current()) === "AR" ? "العربية" : "English"}</span>
        }>
          <Show when={mobile()}>
            <div class="shuruh-tabs" role="group" aria-label="Commentary languages">
              <For each={["en","ar","both"] as const}>{lang =>
                <button type="button" aria-pressed={(only() || "both") === lang} onClick={() => setPreference(lang)}>
                  {lang === "en" ? "English" : lang === "ar" ? "العربية" : "Both"}
                </button>}
              </For>
            </div>
          </Show>
        </Show>} />
      <Show when={current()} keyed>{entry =>
        <ShuruhPassage modal={p.modal} selection={selection}
          entry={entry} heading={p.heading || entry.href?.includes("/heading/")} bookAlias={p.bookAlias} />
      }</Show>
    </Show>
  </div>;
}

function ShuruhPassage(p: {
  entry: Row; heading?: boolean; bookAlias?: string;
  modal?: boolean; selection: SharhLanguageSelection;
}) {
  const [result, {refetch}] = readerResource(
    () => (p.entry.hasEnglish != null || p.entry.hasArabic != null) && p.entry.href,
    async href => {
      try {
        const page = await load("/pages" + href);
        const body = page.items.find((item: Row) => String(item.id) === String(p.entry.id));
        if (body) return { entry: { ...p.entry, ...body } };
      } catch { /* Keep the picker available to try another work. */ }
      return { error: "This explanation could not load." };
    },
  );
  return <>
    <Show when={p.bookAlias}>
      <div class="shuruh-source">
        <span dir="auto">{p.entry.passageTitle || p.entry.passageTitleAr}</span>
        <a href={"/sharh/" + p.entry.alias + "?book=" + encodeURIComponent(p.bookAlias!)}>Browse commentary</a>
      </div>
    </Show>
    <Show when={!result.loading} fallback={<p role="status">Loading explanation…</p>}>
      <FeedbackMessage error message={result()?.error} retry={() => refetch()} />
      <Show when={!result()?.error}>
        <Explanation full={p.modal} selection={p.selection}
          entry={result()?.entry || p.entry} href={p.entry.href} heading={p.heading} />
      </Show>
    </Show>
  </>;
}

export function BookShuruh(p: {book: Row}) {
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  const [works, { refetch }] = readerResource(() => ready() && p.book.alias,
    async alias => load("/reader/hadith/" + encodeURIComponent(alias) + "/shuruh").catch(() => ({ items: [], error: "Book commentaries could not load." })),
    { initialValue: { items: [] } as Row });
  return <Show when={!works.latest?.error} fallback={<button class="shuruh-button" type="button" onClick={() => refetch()}>Retry loading Shurūḥ</button>}>
    <ShuruhButton entries={works.latest?.items} reference={p.book.name_en} bookAlias={p.book.alias} />
  </Show>;
}

export function ShuruhButton(p: {entries?: Row[]; reference: string; compact?: boolean; heading?: boolean; bookAlias?: string}) {
  const [trigger, setTrigger] = createSignal<HTMLButtonElement>();
  let top = 0;
  function close() {
    const button = trigger();
    setTrigger(undefined);
    // Earlier sections may have loaded while the dialog locked page scrolling.
    if (button?.isConnected) {
      const delta = button.getBoundingClientRect().top - top;
      if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
    }
  }
  const [interactive, setInteractive] = createSignal(false);
  onMount(() => setInteractive(true));
  const count = () => p.entries?.length || 0;
  const label = () => "Shurūḥ for " + p.reference + " (" + count() + ")";
  return <Show when={count() > 0 || (!p.bookAlias && p.entries != null)}>
    <IconButton icon="book" class={p.compact ? undefined : "shuruh-button"} label={label()} count={count()} aria-haspopup={count() ? "dialog" : undefined} disabled={!interactive() || !count()} onClick={event => {
      top = event.currentTarget.getBoundingClientRect().top;
      setTrigger(event.currentTarget);
    }}>
      <Show when={!p.compact}>Shurūḥ</Show>
    </IconButton>
    <Show when={trigger() && count() > 0}>
      <Portal>
        <ShuruhDialog {...p} entries={p.entries!} close={close} />
      </Portal>
    </Show>
  </Show>;
}

function ShuruhDialog(p: {entries: Row[]; reference: string; heading?: boolean; bookAlias?: string; close: () => void}) {
  let dialog!: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    onCleanup(() => dialog.close());
  });
  return <dialog ref={dialog} class="ui-dialog shuruh-dialog" aria-label={"Shurūḥ for " + p.reference}
    onClose={p.close} onClick={event => { if (event.target === dialog) {
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    }}}>
    <DialogHeading onClose={() => dialog.close()}>Shurūḥ <small class="shuruh-reference">{p.reference} · {p.entries.length} {p.bookAlias ? (p.entries.length === 1 ? "work" : "works") : (p.entries.length === 1 ? "explanation" : "explanations")}</small></DialogHeading>
    <ShuruhReader entries={p.entries} heading={p.heading} modal bookAlias={p.bookAlias} />
  </dialog>;
}

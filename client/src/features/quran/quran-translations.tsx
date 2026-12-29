import { ayahTitleRange, BrowserTitle } from "../../shared/browser-title";
import { onTranslationSession } from "../account/google-sign-in";
import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import { createStudyReading } from "./study-reading";
import { AyahTabs } from "./ayah-tabs";
import { NotFound } from "../../shared/not-found";
import { readerHref } from "../../shared/reader-link";
import { readerResource } from "../admin/reader-refresh";
import { quranPassage } from "../../shared/structured-data";
import { PageMetadata, latestRevision, PageUpdated } from "../../shared/page-metadata";
import { AyahHero } from "./ayah-hero";
import { BookPage } from "../reader/book-page";
import { useQuranReadingKeys } from "./quran-reading-keys";

import { HttpStatusCode } from "@solidjs/start";
import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { Icon } from "../../shared/icon";
import { load, type Row } from "../../shared/data";
import { publishBookPagination } from "../reader/book-pagination";
import { BookHeadingMenu } from "../reader/book-heading-menu";
import { SourceHeadingRail } from "../reader/source-heading-rail";
import { ReadingActions } from "../reader/reading-actions";
import { devicePreferences, readPreferences, savePreference } from "../settings/preferences";
import { AyahDialog } from "./ayah-dialog";
import { digits, QuranSurahHeading } from "./quran-surah-heading";
import { headingPath, loadStudy } from "./quran-study-data";
import { useQuranAudio } from "./quran-study-audio";
import { shareRows } from "./share-rows";
import { translationPreference, TranslationBody, TranslationEntry } from "./translation-entry";
import "./quran-translations.css";

const base = "/quran/translations";

async function loadTranslations(reference: string) {
  const [study, comparison] = await Promise.all([
    loadStudy("/quran:" + reference, defaultTranslationAlias),
    shareRows("/pages" + base + "/quran:" + reference),
  ]);
  return { study, entries: comparison.items, reference };
}

function TranslationReader(p: { books: Row[]; data: Awaited<ReturnType<typeof loadTranslations>> }) {
  useQuranReadingKeys();
  const { study, entries, reference } = p.data;
  const surah = study.address.surah;
  const verse = study.source.find(v => v.num === reference)!;
  const reading = createStudyReading([verse]);
  const preference = translationPreference();
  const [disabled, setDisabled] = createSignal<string[]>([]);
  const [order, setOrder] = createSignal<string[]>([]);
  const [updating, setUpdating] = createSignal(false);
  let dragged = "";
  function applyPreferences(saved?: Row) {
    preference.setPreferred(saved?.preferredAlias || defaultTranslationAlias);
    setDisabled(saved?.disabledAliases || []);
    setOrder(saved?.order || []);
  }
  function syncPreferences() {
    applyPreferences(devicePreferences().translations);
  }
  onMount(() => {
    let active = true;
    syncPreferences();
    const localAtOpen = JSON.stringify(devicePreferences().translations);
    void readPreferences().then(saved => {
      if (active && localAtOpen === JSON.stringify(devicePreferences().translations) && !updating() && !preference.saving()) applyPreferences(saved.translations);
    }).catch(() => {});
    onCleanup(() => { active = false; });
    window.addEventListener("quran-study-dialog-closed", syncPreferences);
    onCleanup(() => window.removeEventListener("quran-study-dialog-closed", syncPreferences));
  });
  publishBookPagination(() => ({
    chapterReader: true,
    studyLocation: {url: "/quran:" + reference, reference},
    previous: study.previous ? base + study.previous : undefined,
    next: study.next ? base + study.next : undefined,
  }));
  const fixedAlias = defaultTranslationAlias;
  const ranked = (alias: string) => {
    const index = order().indexOf(alias);
    return index < 0 ? Infinity : index;
  };
  const ordered = () => [...entries].sort((a, b) =>
    Number(b.alias === fixedAlias) - Number(a.alias === fixedAlias) ||
    Number(disabled().includes(a.alias)) - Number(disabled().includes(b.alias)) ||
    ranked(a.alias) - ranked(b.alias));
  const visible = () => ordered().filter(entry => !disabled().includes(entry.alias));
  async function updateList(field: "disabledAliases" | "order", values: string[]) {
    if (updating() || preference.saving()) return;
    setUpdating(true);
    preference.setError("");
    try {
      const saved = await savePreference("translations", field, values);
      if (field === "order") setOrder(saved.translations.order);
      else setDisabled(saved.translations.disabledAliases);
    } catch {
      preference.setError("Translation settings could not be saved.");
    } finally {
      setUpdating(false);
    }
  }
  function move(alias: string, target: string) {
    const aliases = Array.from(new Set(visible().map(e => String(e.alias)))).filter(a => a !== fixedAlias);
    const from = aliases.indexOf(alias), to = aliases.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    aliases.splice(from, 1);
    aliases.splice(to, 0, alias);
    const reordered = [...order()];
    let index = 0;
    const merged = reordered.map(a => aliases.includes(a) ? aliases[index++] : a);
    void updateList("order", [...merged, ...aliases.slice(index)]);
  }
  const preview = () => visible().find(entry => entry.alias === preference.preferred()) || visible()[0];
  const selection = useQuranAudio().selection(reference);
  const title = "Surah " + study.chapter.title_en + " " + reference + " | " + study.parent.title_en + " | Quran translations";
  const headings = study.headings;
  const activeHeading = study.focusHeading;
  const headingHref = (heading: Row) => base + "/quran:" + heading.start;
  const adjacentSurah = (chapter?: Row) => chapter && {
    ...chapter, path: base + "/quran:" + Number(chapter.h1) + ":" + (Number(chapter.h1) === 1 ? 0 : 1),
  };
  return <>
    <BookHeadingMenu current={activeHeading.title_en} activeId={Number(activeHeading.id)}
      items={headings} href={headingHref}/>
    <BookPage layout="reader" class="quran-translations quran-study-layout ux-system" data-reader-quran-ref={reference}>
    <section class="col-lg">
    <PageMetadata browserTitle={[ayahTitleRange(reference), "Translations", study.chapter.title_en]}
      entity={quranPassage(study.chapter, reference)} title={title} path={base + "/quran:" + reference}
      description={study.chapter.title_en + " " + reference + ": " + (verse.body_en || verse.body)}
      previous={study.previous ? base + study.previous : undefined} next={study.next ? base + study.next : undefined}
      modified={latestRevision([verse.lastfixed])} />
    <h1 class="visually-hidden">{title}</h1>
    <QuranSurahHeading chapter={study.chapter} surah={surah}/>
    <nav class="passage-context chapter-breadcrumbs" aria-label="Reading location">
      <For each={["en","ar"]}>{lang => <div lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
        <a href="/quran">{lang === "ar" ? "القرآن" : "Quran"}</a> ›{" "}
        <a href={"/quran/" + surah}>{lang === "ar" ? digits(surah) + " " + study.chapter.title : surah + " " + study.chapter.title_en}</a> ›{" "}
        <a href={"/quran/" + headingPath(study.parent)}>{lang === "ar" ? "مقطع " + digits(+study.parent.h2) : "Passage " + Number(study.parent.h2)}</a>
      </div>}</For>
    </nav>
    <ReadingActions book={{alias:"quran",type:"quran"}} item={verse} quranTranslation={preference.preferred()} ayahDiscussion
      ayahHero={{play: selection?.play, study: () => (<>
        <AyahDialog refNum={reference} references={study.source.map(v => v.num)}
          studyPage={study} separateTriggers tafsirTrigger hero/>
        <a href={"/quran:" + reference} title="Study selected ayah" aria-label="Study selected ayah"><Icon name="study"/></a>
      </>)}}
      renderPassage={toolbar => <>
        <section class="quran-study-passage"><AyahHero renderVerse={reading.variant() ? reading.render : undefined} verses={[verse]} words={study.words} studyHref={"/quran:" + reference}
          previousHref={study.previous && base + study.previous} nextHref={study.next && base + study.next}>
          <Show when={preview()} keyed>{entry => <div class="quran-study-hero-translation">
            <sup>{reference}</sup>{" "}<TranslationBody entry={entry} preview prefix="translation-preview"/>
            <span class="quran-study-attribution"> — {entry.shortName_en}</span>
          </div>}</Show>
          {toolbar()}
          <AyahTabs verses={[verse]} stop={selection?.stop}/>
        </AyahHero></section>
        <header class="quran-study-section-header ayah-dialog-heading">
          <strong>{reference} {study.chapter.title_en}</strong>
          <div class="quran-section-heading-actions">
            <a class="btn btn-sm btn-outline-secondary" href={"/quran:" + reference}><Icon name="study"/> Study</a>
            <AyahDialog refNum={reference} references={study.source.map(v => v.num)} studyPage={study} separateTriggers tafsirTrigger/>
            <a class="btn btn-sm btn-outline-secondary" href="/quran/settings" aria-label="Quran settings"><Icon name="gear"/></a>
          </div>
        </header>
        <For each={ordered()} fallback={<p>No translations available for this ayah.</p>}>
          {entry => <TranslationEntry entry={entry} book={p.books.find(b => b.alias === entry.alias)} prefix={"translation-" + entry.id} preferred={preference.preferred()} saving={preference.saving() || updating()} prefer={preference.prefer}
            hiddenText={disabled().includes(entry.alias)}
            toggle={entry.alias !== fixedAlias || disabled().includes(entry.alias) ? () => void updateList("disabledAliases",
              disabled().includes(entry.alias) ? disabled().filter(a => a !== entry.alias) : [...disabled(), entry.alias]) : undefined}
            reorder={entry.alias === fixedAlias ? undefined : {
              start: () => { dragged = entry.alias; }, end: () => { dragged = ""; },
              drop: () => move(dragged, entry.alias),
              step: delta => {
                const enabled = visible(), index = enabled.findIndex(e => e.alias === entry.alias);
                if (enabled[index + delta]) move(entry.alias, enabled[index + delta].alias);
              }
            }}/>}
        </For>
        <Show when={preference.error()}><p role="alert">{preference.error()}</p></Show>
      </>}/>
      <PageUpdated date={latestRevision([verse.lastfixed])} />
    </section>
    <SourceHeadingRail book={{alias:"quran", shortName_en:"Quran Translations"}} bookHref={readerHref("/books?translation")} chapter={study.chapter}
      heading={activeHeading} activeId={Number(activeHeading.id)} items={headings} href={headingHref}
      previous={adjacentSurah(study.previousChapter)} next={adjacentSurah(study.nextChapter)}/>
    </BookPage>
  </>;
}

export function QuranTranslations(p: { reference: string }) {
  const [catalog, {refetch: reloadBooks}] = createResource(() => load("/catalog/translation").catch(() => undefined));
  const [result, {refetch}] = readerResource(() => p.reference, async reference => {
    try { return { data: await loadTranslations(reference) }; }
    catch (e) { return { error: (e as Error).message, status: (e as Row).status || 503 }; }
  });
  onTranslationSession(() => { void reloadBooks(); void refetch(); });
  return <Show when={result()} keyed>{r => r.status === 404 || r.status === 416 ? <NotFound status={r.status}/> : r.data ? <TranslationReader data={r.data} books={catalog()?.books || []}/> :
    <section role="alert"><BrowserTitle value={[p.reference, "Translations unavailable"]} />
      <HttpStatusCode code={r.status}/>{r.error} <button onClick={() => refetch()}>Retry</button></section>
  }</Show>;
}

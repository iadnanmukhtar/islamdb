import { defaultTranslationAlias } from "../../../../shared/quran-translation";
import { FeedbackMessage } from "../../shared/feedback-message";
import {
  createMemo,
  createResource,
  createSignal,
  createUniqueId,
  onCleanup,
  For,
  Show,
  Suspense,
} from "solid-js";
import { Portal } from "solid-js/web";
import { defaultTafsir, selectedTafsir, rememberTafsir, tafsirPassageBooks } from "./tafsir-choice";
import { Icon } from "../../shared/icon";
import { DialogPageControls } from "../../shared/dialog-heading";
import { readerHref } from "../../shared/reader-link";
import { load, type Row } from "../../shared/data";
import { tafsirPreferenceRank, devicePreferences } from "../settings/preferences";
import {
  CommentaryBookSwitcher,
  type CommentaryChoice,
} from "../reader/commentary-book-switcher";
import { translationPreference, TranslationEntry, TranslationBody } from "./translation-entry";
import { SharhLanguageColumns } from "../sharh/sharh-language-columns";
import { ExplanationActions } from "../hadith/explanation-actions";
import { CommentaryBody } from "./tafsir-passage";
import { TafsirBasmalah } from "./quran-surah-heading";
import { ArabicVerse } from "./quran-verse-words";
import { ayahNumber, loadStudyWords, type StudyPage } from "./quran-study-data";
import { shareRows } from "./share-rows";
import "./ayah-dialog.css";

export type OpenAyahDialog = (reference: string, view: "translations" | "tafsir") => void;

export function AyahDialog(p: {
  bindOpen?: (open: OpenAyahDialog) => void;
  refNum: string;
  markerOnly?: boolean;
  allTranslations?: boolean;
  translationAlias?: string;
  tafsirTrigger?: boolean;
  separateTriggers?: boolean;
  hero?: boolean;
  references?: string[];
  studyPage?: StudyPage;
  chapter?: { h1: number; title_en: string; end: string };
}) {
  let dialog!: HTMLDialogElement, body!: HTMLElement;
  const id = createUniqueId();
  const [opened, setOpened] = createSignal(false),
    [tab, setTab] = createSignal("translations"),
    [chosen, setChosen] = createSignal("");
  const [work, setWork] = createSignal(defaultTafsir);
  const {preferred, setPreferred, saving, error, setError, prefer} = translationPreference();
  const reference = () => chosen() || p.refNum;
  const chapter = () => p.studyPage?.chapter || p.chapter;
  const translations = () => tab() === "translations";
  const tafsirPath = (alias: string) =>
    "/quran/tafsir/" + encodeURIComponent(alias) + "/quran:" + reference();
  const fullPath = () =>
    translations()
      ? "/quran/translations/quran:" + reference()
      : tafsirPath(work());
  const title = () =>
    (translations() ? "Translations" : "Tafsir") + " of Quran " + reference();
  function choose(ref: string) {
    setChosen(ref);
    body?.scrollTo(0, 0);
  }
  function selectWork(alias: string) {
    setWork(alias);
    rememberTafsir(alias);
    body?.scrollTo(0, 0);
  }
  function adjacent(delta: number) {
    const [s, n] = reference().split(":").map(Number);
    const index = p.references?.indexOf(reference()) ?? -1;
    if (index >= 0 && p.references?.[index + delta])
      return p.references[index + delta];
    const current = chapter();
    if (current && Number(current.h1) === s) {
      const next = n + delta;
      if (
        next >= (s === 1 ? 0 : 1) &&
        next <= ayahNumber(current.end)
      )
        return s + ":" + next;
    }
    return undefined;
  }
  function onAyahKey(event: KeyboardEvent) {
    if (!dialog.matches(":modal") || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    const target = event.target;
    if (
      event.defaultPrevented || event.isComposing || event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey ||
      !(target instanceof HTMLElement) ||
      (target.closest("dialog") !== dialog &&
        !(target === document.body && document.querySelectorAll("dialog:modal").length === 1)) ||
      target.isContentEditable || target.closest("input,textarea,select,[role=textbox]")
    ) return;
    const ref = adjacent(event.key === "ArrowRight" ? 1 : -1);
    if (ref) {
      event.preventDefault();
      if (body.contains(target)) dialog.focus({preventScroll:true});
      choose(ref);
    }
  }
  const [catalog, { refetch: retryCatalog }] = createResource(
    () => opened() && !translations(),
    tafsirPassageBooks,
  );
  const choices = createMemo<CommentaryChoice[]>(() =>
    (catalog.state === "ready" ? catalog() || [] : [])
      .filter(
        (b) =>
          b.alias === work() ||
          !devicePreferences().tafsirs?.disabledAliases?.includes(b.alias),
      )
      .map((b) => ({
        alias: b.alias,
        label: b.railName || b.shortName_en || b.name_en,
        language: b.language === "ar" ? ("ar" as const) : ("en" as const),
        href: b.href + "/quran:" + reference(),
        search: [b.name_en, b.name, b.author, b.fullAuthor].join(" "),
        size: b.size,
      }))
      .sort(
        (a, b) =>
          tafsirPreferenceRank(a,devicePreferences().tafsirs?.order) - tafsirPreferenceRank(b,devicePreferences().tafsirs?.order) ||
          Number(b.alias === defaultTafsir) - Number(a.alias === defaultTafsir) ||
          a.label.localeCompare(b.label),
      ),
  );
  const visibleWorks = () =>
    choices().filter(
      (c) =>
        c.language ===
        (choices().find((b) => b.alias === work())?.language || "en"),
    );
  function otherWork(delta: number) {
    const books = visibleWorks(),
      index = books.findIndex((b) => b.alias === work());
    return index >= 0 && books.length > 1
      ? books[(index + delta + books.length) % books.length]
      : undefined;
  }
  const [entries, { refetch }] = createResource(
    () => opened() && fullPath(),
    async (path) => {
      try {
        if (path.startsWith("/quran/translations/"))
          return { ...(await shareRows("/pages" + path)) } as Row;
        const page = await load("/pages" + path);
        return page.canonicalHref && !page.items
          ? await load("/pages" + page.canonicalHref)
          : page;
      } catch (e) {
        // A saved book may have been withdrawn since the last visit. Only
        // recover the current request, never a later selection or a network error.
        if ((e as { status?: number }).status === 410 && opened() && !translations()
          && path === fullPath() && work() !== defaultTafsir) {
          selectWork(defaultTafsir);
          return;
        }
        return { error: (e as Error).message } as Row;
      }
    },
  );
  const localVerse = () =>
    p.studyPage?.source.find((v) => v.num === reference());
  const [external] = createResource(
    () => opened() && !localVerse() && reference(),
    async (ref) => {
      const [surah, ayah] = ref.split(":").map(Number);
      const [verses, words] = await Promise.all([
        load("/pages/quran:" + ref).catch(() => ({ items: [] })),
        loadStudyWords(surah, ayah, ayah),
      ]);
      return { verse: verses.items[0], words: words[ayah] };
    },
  );
  const source = () => localVerse() || external()?.verse;
  const words = () =>
    localVerse()
      ? p.studyPage?.words[ayahNumber(reference())]
      : external()?.words;
  const translationAlias = () => p.studyPage?.address.work || p.translationAlias || preferred();
  const activeTranslation = () =>
    entries()?.items?.find(
      (r: Row) => r.alias === translationAlias(),
    ) || entries()?.items?.[0];
  const visibleTranslations = () => {
    const items = entries()?.items || [];
    if (p.allTranslations) return items;
    const disabled = devicePreferences().translations?.disabledAliases;
    return items.filter((r: Row) => !disabled?.includes(r.alias));
  };
  function tool(
    label: string,
    icon: string,
    action: () => void,
    disabled = false,
  ) {
    return (
      <button
        type="button"
        class="btn btn-sm btn-outline-secondary"
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={action}
      >
        <Icon name={icon} />
      </button>
    );
  }
  const open: OpenAyahDialog = (ref, view) => {
    setChosen(ref);
    setPreferred(devicePreferences().translations?.preferredAlias || defaultTranslationAlias);
    setWork(selectedTafsir());
    setError("");
    setTab(view);
    setOpened(true);
  };
  p.bindOpen?.(open);
  return (
    <>
      <For each={p.markerOnly ? [] : p.tafsirTrigger ? ["tafsir"] : p.separateTriggers ? ["tafsir", "translations"] : ["study"]}>
        {(kind) => (
          <button
            type="button"
            class={
              p.separateTriggers && p.references && !p.hero
                ? "btn btn-sm btn-outline-secondary quran-section-heading-action"
                : undefined
            }
            title={p.separateTriggers ? "View " + kind : undefined}
            aria-label={kind === "study" ? undefined : "View " + kind}
            onClick={() => open(p.refNum, kind === "tafsir" || (kind === "study" && !translations()) ? "tafsir" : "translations")}
          >
            <Show
              when={p.separateTriggers}
              fallback={"Study ayah " + reference()}
            >
              <Show when={p.references || p.hero}>
                <Icon name={kind === "tafsir" ? "tafsir" : "translate"} />
              </Show>
              <span class="ayah-action-label">
                {kind === "tafsir" ? "Tafsir" : "Translations"}
              </span>
            </Show>
          </button>
        )}
      </For>
      <Show when={opened()}>
        <Portal>
          <dialog
            ref={(el) => {
              dialog = el;
              // Updating the ayah can replace the focused control and return focus to the body.
              window.addEventListener("keydown", onAyahKey);
              onCleanup(() => window.removeEventListener("keydown", onAyahKey));
              queueMicrotask(() => {
                if (el.isConnected && !el.open) el.showModal();
              });
            }}
            class="ui-dialog ayah-dialog"
            aria-labelledby={id + "-title"}
            onClose={() => {
              setOpened(false);
              setChosen("");
              window.dispatchEvent(new Event("quran-study-dialog-closed"));
            }}
          >
            <header class="ayah-dialog-header">
              <h2 id={id + "-title"}>{title()}</h2>
              <DialogPageControls
                label="Ayah dialog controls"
                href={readerHref(fullPath())}
                onClose={() => dialog.close()}
                afterLink={
                  <a class="btn btn-sm btn-outline-secondary" href={readerHref("/quran/settings")}
                    aria-label="Quran settings" title="Quran settings">
                    <Icon name="gear" />
                  </a>
                }
              >
                {tool(
                  "Previous ayah",
                  "arrow-left-short",
                  () => choose(adjacent(-1)!),
                  !adjacent(-1),
                )}
                {tool(
                  "Next ayah",
                  "arrow-right",
                  () => choose(adjacent(1)!),
                  !adjacent(1),
                )}
                <Show when={!translations()}>
                  {tool(
                    "Previous tafsir",
                    "chevron-up",
                    () => selectWork(otherWork(-1)!.alias),
                    !otherWork(-1),
                  )}
                  {tool(
                    "Next tafsir",
                    "chevron-down",
                    () => selectWork(otherWork(1)!.alias),
                    !otherWork(1),
                  )}
                </Show>
              </DialogPageControls>
            </header>
            <Show when={!translations()}>
              <div class="ayah-dialog-tafsir-switcher">
                <Show when={catalog.state === "ready" && catalog() === null}>
                  <button onClick={() => retryCatalog()}>
                    Retry loading tafsir books
                  </button>
                </Show>
                <Show when={choices().length}>
                  <CommentaryBookSwitcher
                    tafsir
                    choices={choices()}
                    alias={work()}
                    title={
                      choices().find((c) => c.alias === work())?.label || work()
                    }
                    passage={fullPath()}
                    onSelect={(c) => selectWork(c.alias)}
                  />
                </Show>
              </div>
            </Show>
            <section class="ayah-dialog-body" ref={body}>
              <Suspense fallback={<p role="status">Loading…</p>}>
                <Show when={opened()}>
                  <Show
                    when={translations() && source() && activeTranslation()} keyed
                  >
                    {(entry) => (
                      <section class="ayah-dialog-hero">
                        <div class="tafsir-source-ayahs" dir="rtl" lang="ar">
                          <ArabicVerse
                            verse={source()!}
                            words={words()}
                            marker
                          />
                        </div>
                        <div class="ayah-dialog-hero-translation reader-commentary">
                          <sup>{reference()}</sup>
                          {" "}
                          <TranslationBody
                            entry={entry}
                            preview
                            prefix={id + "-hero"}
                          />{" "}
                          — {entry.shortName_en}
                        </div>
                      </section>
                    )}
                  </Show>
                  <header class="quran-study-section-header ayah-dialog-heading">
                    <strong>
                      {reference()} {chapter()?.title_en}
                    </strong>
                    <div role="group" aria-label="Ayah view" class="btn-group">
                      <For each={["tafsir", "translations"]}>
                        {(kind) => (
                          <button
                            type="button"
                            aria-pressed={tab() === kind}
                            class="btn btn-sm btn-outline-secondary"
                            onClick={() => {
                              setTab(kind);
                              body.scrollTo(0, 0);
                            }}
                          >
                            {kind === "tafsir" ? "Tafsir" : "Translations"}
                          </button>
                        )}
                      </For>
                    </div>
                  </header>
                  <FeedbackMessage error message={entries()?.error} retry={() => refetch()} />
                  <Show
                    when={translations()}
                    fallback={
                      <>
                        <TafsirBasmalah reference={reference()} alias={translationAlias()} />
                        <Show when={source()}>
                          {(v) => (
                            <div
                              class="ayah-dialog-source tafsir-source-ayahs"
                              lang="ar"
                              dir="rtl"
                            >
                              <bdi dir="ltr">{reference()}</bdi>{" "}
                              <ArabicVerse verse={v()} words={words()} marker />
                            </div>
                          )}
                        </Show>
                        <For
                          each={entries()?.items}
                          fallback={
                            <Show when={!entries.loading && !entries()?.error}>
                              <p>No tafsir text is available for this ayah.</p>
                            </Show>
                          }
                        >
                          {(entry) => (
                            <article class="reader-commentary tafsir-commentary">
                              <SharhLanguageColumns
                                id={id + "-columns-" + entry.id}
                                english={entry.html_en}
                                arabic={entry.html_ar}
                                render={(lang) => (
                                  <CommentaryBody entry={entry} lang={lang} />
                                )}
                              />
                              <Show when={entry.html_ur}>
                                <CommentaryBody entry={entry} lang="ur" />
                              </Show>
                              <Show when={entry.id}>
                                <ExplanationActions
                                  entryId={entry.id}
                                  sourceKey={[
                                    "tafsir",
                                    work(),
                                    entries()?.surah,
                                    entry.ayahFrom,
                                  ].join(":")}
                                  text={[entry.text_en, entry.text]
                                    .filter(Boolean)
                                    .join("\n\n")}
                                />
                              </Show>
                            </article>
                          )}
                        </For>
                      </>
                    }
                  >
                    <For
                      each={visibleTranslations()}
                      fallback={
                        <Show when={!entries.loading && !entries()?.error}>
                          <p>No translations available for this ayah.</p>
                        </Show>
                      }
                    >
                      {(entry: Row) => (
                        <TranslationEntry entry={entry} prefix={id + "-" + entry.id} saving={saving()} preferred={preferred()} prefer={prefer} />
                      )}
                    </For>
                    <Show when={error()}>
                      <p role="alert">{error()}</p>
                    </Show>
                  </Show>
                </Show>
              </Suspense>
            </section>
          </dialog>
        </Portal>
      </Show>
    </>
  );
}

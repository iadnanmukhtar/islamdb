import { readerApiKey } from "../../shared/api-path";
import { readerResource } from "../admin/reader-refresh";
import { CanonicalLocation, SourceLocation } from "./canonical-location";
import { ActionMenu } from "../admin/action-menu";
import { RecordAction } from "../admin/record-action";
import { InlineText } from "../admin/inline-text";
import { ContentEditor, editorEnabled } from "../admin/content-editor";
import { FeedbackMessage } from "../../shared/feedback-message";
import { SharhLanguageColumns } from "../sharh/sharh-language-columns";
import type { ColumnLanguage } from "./language-columns";
import { ContentShare } from "./content-share";
import {
  type JSX,
  For,
  Show,
  Suspense,
  createResource,
  createMemo,
  createEffect,
  createSignal,
  onMount,
  onCleanup,
} from "solid-js";
import { Icon } from "../../shared/icon";
import { load, type Row } from "../../shared/data";
import { html } from "../../shared/text";
import { PassageText } from "../reader/passage-text";
import { ExplanationActions } from "./explanation-actions";
import { HadithCard } from "./hadith-card";
const digits = (s: string) =>
  s.replace(/\d/g, (c) => String.fromCharCode(1632 + Number(c)));
export function metadataSections(data: Row) {
  return [
    [
      "grades",
      "Scholarly Grades",
      data.opinions || [...(data.legacyGrades || []), ...(data.grades || [])],
    ],
    ["narrators", "Chain of Narrators", data.narrators],
    ["also", "Also found in", data.also],
    [
      "explanations",
      "Explanations",
      data.explanations?.filter((r: Row) => r.text || r.text_en || editorEnabled("sharh", r.id)),
    ],
    ["definitions", "Definitions", data.definitions],
    ["similar", "Similar Hadiths", data.similar],
  ] as const;
}

function ExplanationBody(p: {
  entryId:unknown; heading?:boolean; lang: string;
  body: string; rendered?: string;
  id: string;
  expanded: boolean;
  toggle: () => void;
  controls: string;
}) {
  let content!: HTMLDivElement;
  const [long, setLong] = createSignal(false);
  onMount(() => {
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
      <Show when={long() || p.expanded}>
        <button
          type="button"
          class="hadith-explanation-toggle ui-disclosure-summary"
          aria-controls={p.controls}
          aria-expanded={p.expanded}
          onClick={p.toggle}
        >
          {ar
            ? p.expanded ? "عرض أقل" : "عرض المزيد"
            : p.expanded ? "Show less" : "Read more"}
        </button>
      </Show>
    </div>
  );
}

export function Explanation(p: { entry: Row; href?: string; heading?: boolean; preferred?: ColumnLanguage }) {
  const [expanded, setExpanded] = createSignal(false);
  const anchor = () => (p.heading ? "note-heading-sharh-" : "note-sharh-") + p.entry.id;
  const bodyId = (lang: string) => (p.heading ? "heading-sharh-" : "reminder-sharh-") + p.entry.id + "-" + lang;
  return (
    <article class="reminder-explanation" id={anchor()}>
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
        preferred={p.preferred} render={(lang, visible) => (
          <ExplanationBody entryId={p.entry.id} heading={p.heading} lang={lang} rendered={p.entry.rendered?.[lang === "en" ? "text_en" : "text"]} body={lang === "en" ? p.entry.text_en : p.entry.text}
            id={bodyId(lang)} controls={visible().map(bodyId).join(" ")}
            expanded={expanded()} toggle={() => setExpanded(!expanded())} />
        )} />
      <Show when={p.heading}><div class="reading-action-bar"><ContentShare sourceKey={"heading-sharh:" + p.entry.id} body={p.entry.text_en || p.entry.text}/></div></Show>
      <Show when={!p.heading}><Suspense><ExplanationActions entryId={p.entry.id} text={p.entry.text_en || p.entry.text}/></Suspense></Show>
    </article>
  );
}

export function HadithDetails(p: { data: Row; reminder?: boolean }) {
  const d = () => p.data;
  const [expanded, setExpanded] = createSignal(false);
  const similarKey = () => d().similarPath && readerApiKey(d().similarPath);
  const [requested, setRequested] = createSignal(false);
  onMount(() => {
    if (!p.reminder && similarKey() && history.state?.openSimilarReport === similarKey()) {
      setRequested(true);
      setExpanded(true);
    }
  });
  // Content above the disclosure (including Sharḥ previews) can finish laying
  // out during the fetch. Yield immediately if the reader moves elsewhere.
  let releaseWhenStable: (() => void) | undefined;
  let releaseAnchor: (() => void) | undefined;
  onCleanup(() => releaseAnchor?.());
  function anchorSimilar(event: MouseEvent & { currentTarget: HTMLElement }) {
    releaseAnchor?.();
    const button = event.currentTarget;
    const top = button.getBoundingClientRect().top;
    const restore = () => {
      const delta = button.getBoundingClientRect().top - top;
      if (button.isConnected && Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });
    };
    const observer = new ResizeObserver(() => {
      restore();
      releaseWhenStable?.();
    });
    observer.observe(button.closest(".hadith-details")!);
    const input = new AbortController();
    let timer = 0;
    releaseAnchor = () => {
      observer.disconnect();
      input.abort();
      window.clearTimeout(timer);
      releaseAnchor = undefined;
      releaseWhenStable = undefined;
    };
    for (const type of ["wheel", "touchstart", "pointerdown", "keydown", "resize", "hashchange"])
      window.addEventListener(type, releaseAnchor, { signal: input.signal, passive: true });
    releaseWhenStable = () => {
      window.clearTimeout(timer);
      if (expanded() && related.loading) return;
      timer = window.setTimeout(() => {
        restore();
        releaseAnchor?.();
      }, 350);
    };
  }
  function toggleSimilar(open: boolean) {
    setExpanded(open);
    if (open) setRequested(true);
    history.replaceState({ ...history.state, openSimilarReport: open ? similarKey() : null }, "");
  }
  const [related, { refetch }] = readerResource<string, { items?: Row[]; error?: string }>(
    () => requested() && similarKey(),
    async (path: string) => {
      try {
        return { items: (await load(path)).similar as Row[] };
      } catch {
        return { error: "Similar hadiths could not load." };
      }
    },
    // Keep the report mounted while the disclosure loads its first set of cards.
    { initialValue: {} },
  );
  createEffect(() => {
    if (!expanded() || !related.loading) releaseWhenStable?.();
  });
  const sections = createMemo(() => metadataSections(d()));
  return (
    <div class="hadith-details">
      <For
        each={sections().filter(
          ([id]) => !p.reminder || (id !== "also" && id !== "similar"),
        ).map(([id]) => id)}
      >
        {(id) => {
          const section = () => sections().find(([key]) => key === id)!;
          const title = section()[1];
          const deferred = () => id === "similar" && !!d().similarPath;
          const availableEntries = () => deferred() ? related.latest?.items : section()[2];
          const entries = () => id === "similar" && !expanded() ? [] : availableEntries() || [];
          return (
          <Show when={deferred() || availableEntries()?.length || (["similar", "grades", "narrators", "explanations"].includes(id) && d().book?.type === "hadith" && editorEnabled("item", d().item.id))}>
            <section id={id} class="hadith-metadata">
              <span
                id={
                  "hadith-metadata-" +
                  d().item.id +
                  "-" +
                  {
                    narrators: "isnad",
                    also: "also-found",
                    explanations: "sharh",
                    definitions: "gharib",
                    similar: "mushabihah",
                    grades: "grades",
                  }[id]
                }
              />
              <Show when={id !== "similar"} fallback={
                <HadithDisclosure title={title} arabic="أحاديث مشابهة" open={expanded()}
                  onActivate={anchorSimilar} onToggle={toggleSimilar}>
                  <ActionMenu label={title + " actions"}>
                    <ContentEditor kind="item" id={d().item.id} action="hadiths_sim.add" icon="plus" actionLabel="Add similar hadith"/>
                    <Show when={entries().some((r: Row) => r.similarCandidate)}>
                      <RecordAction kind="item" id={d().item.id} op="hadiths_sim.delall" icon="trash" label="Clear similar candidates"/>
                    </Show>
                  </ActionMenu>
                  <Show when={deferred() && expanded()}>
                    <FeedbackMessage message={related.loading ? "Loading similar hadiths…" : related.latest?.items?.length === 0 ? "No similar hadiths found." : undefined} />
                    <FeedbackMessage error message={related.latest?.error} retry={() => refetch()} />
                  </Show>
                  <Show when={entries().length}>
                    <p class="hadith-reference-index">
                      <For
                        each={Object.entries(
                          Object.groupBy(entries() as Row[], (r) => String(r.alias)),
                        )}
                      >
                        {([alias, records], group) => (
                          <>
                            {group() > 0 && " · "}
                            <span class="hadith-reference-book">{alias}</span>{" "}
                            <For each={records}>
                              {(r, i) => (
                                <>
                                  {i() > 0 && ", "}
                                  <a href={"/" + r.internal_ref}>{r.num}</a>
                                </>
                              )}
                            </For>
                          </>
                        )}
                      </For>
                    </p>
                  </Show>
                  <For each={entries()}>{r =>
                    <HadithCard similar similarParentId={d().item.id} book={r} item={r} context={r.originalSections} />
                  }</For>
                </HadithDisclosure>
              }>
              <div class="passage-heading">
                <h2>{title}
                  <ActionMenu label={title + " actions"}>
                  <Show when={id === "grades"}>
                    <RecordAction kind="item" id={d().item.id} op="hdith_grade.add" icon="plus" label="Add scholarly grade"/>
                    <Show when={entries().filter((g: Row) => g.id).length > 1}><ContentEditor kind="item" id={d().item.id} action="hdith_grade.reorder" icon="list-nested" actionLabel="Reorder scholarly grades"/></Show>
                  </Show>
                  <Show when={id === "narrators"}><ContentEditor kind="item" id={d().item.id} action="hdith_narrator.add" icon="plus" actionLabel="Add chain narrator"/></Show>
                  <Show when={id === "explanations"}>
                    <ContentEditor kind="item" id={d().item.id} action="hdith_sharh.add" icon="plus" actionLabel="Add explanation"/>
                    <Show when={entries().length > 1}><ContentEditor kind="item" id={d().item.id} action="hdith_sharh.reorder" icon="list-nested" actionLabel="Reorder explanations"/></Show>
                  </Show>
                  </ActionMenu></h2>
                <h2 lang="ar" dir="rtl">
                  {
                    {
                      grades: "أحكام المحدّثين",
                      narrators: "الإسناد",
                      also: "ورد أيضًا في",
                      explanations: "الشروح",
                      definitions: "غريب الحديث",
                      similar: "أحاديث مشابهة",
                    }[id]
                  }
                </h2>
              </div>
              <Show when={id === "narrators" && d().isnad}>
                <p dir="rtl" lang="ar" innerHTML={html(d().isnad)} />
              </Show>
              <For each={entries()}>
                {(r, index) => (
                  <div>
                    {id === "grades" ? (
                      <div class="passage-heading hadith-grade-opinion">
                        <ActionMenu label="Grade actions">
                        <Show when={r.id}>
                          <ContentEditor kind="item" id={d().item.id} target={r.id} action="hdith_grade.grader_en" icon="person-badge" actionLabel="Choose bilingual grader"/>
                          <ContentEditor kind="item" id={d().item.id} target={r.id} action="hdith_grade.grade_category_id" icon="palette" actionLabel="Grade category"/>
                          <RecordAction kind="item" id={d().item.id} target={r.id} op="hdith_grade.delete" icon="trash" label="Remove scholarly grade"/>
                        </Show>
                        <Show when={r.primary || !r.id}><ContentEditor kind="item" id={d().item.id} action="hadith.graderId" icon="person" actionLabel="Legacy grader"/></Show>
                        <Show when={r.primary || !r.id}><ContentEditor kind="item" id={d().item.id} label="scholarly grade" icon="gear"
                          action="hadith.gradeId"/></Show>
                        </ActionMenu>
                        <Show
                          when={(r.grade_en && (r.grader_en || r.shortName_en)) || (r.id && editorEnabled("item", d().item.id))}
                        >
                          <span lang="en">
                            <InlineText kind="item" id={d().item.id} gradeId={r.id} field="grade_en">{r.grade_en}</InlineText> (<InlineText kind="item" id={d().item.id} gradeId={r.id} field="grader_en"><span class="hadith-grader">{r.grader_en || r.shortName_en}</span></InlineText>)
                          </span>
                        </Show>
                        <span lang="ar" dir="rtl">
                          <Show
                            when={
                              r.grade_color ||
                              (index() < (d().legacyGrades?.length || 0) &&
                                d().item.legacyGradeColor)
                            }
                          >
                            {(color) => (
                              <i
                                class="reminder-grade-dot"
                                style={{ background: color() }}
                              />
                            )}
                          </Show>
                          <InlineText kind="item" id={d().item.id} gradeId={r.id} field="grade">{r.grade}</InlineText> (
                          <InlineText kind="item" id={d().item.id} gradeId={r.id} field="grader"><Show
                            when={r.source_url}
                            fallback={<span class="hadith-grader">{r.grader || r.shortName}</span>}
                          >
                            <a
                              class="hadith-grader"
                              href={r.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {r.grader || r.shortName}
                            </a>
                          </Show></InlineText>
                          )
                        </span>
                      </div>
                    ) : id === "narrators" ? (
                      <div class="reminder-narrator" dir="rtl" lang="ar">
                        <bdi dir="ltr">
                          {digits(String(r.death_text || ""))}
                        </bdi>
                        <div>
                          <a
                            href={r.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {r.vocalized_name || r.name_tashkil || r.name}
                          </a>{" "}
                          <Show when={r.local || r.source_slug?.startsWith("admin-")}><RecordAction kind="item" id={d().item.id} target={r.id} op="hdith_narrator.delete" icon="trash" label="Remove chain narrator"/></Show>
                          <small>{r.display_fullname ?? r.fullname}</small>
                          <p>
                            <em>
                              {[r.reliability, ...(r.flags || [])]
                                .filter(Boolean)
                                .join(" · ")}
                            </em>
                            {(r.reliability || r.flags?.length) &&
                              r.generation_name &&
                              " · "}
                            {r.generation_name}
                          </p>
                        </div>
                        <div
                          class="reminder-narrator-marker"
                          aria-hidden="true"
                        >
                          <b>{digits(String(index() + 1))}</b>
                          <Show when={index() + 1 < entries().length}>
                            <span>{r.formula}</span>
                          </Show>
                        </div>
                      </div>
                    ) : id === "also" ? (
                      <div
                        class="passage-heading hadith-parallel-reference"
                        classList={{ "hadith-parallel-divider": entries().length > 1 }}
                      >
                        <For each={["en", "ar"]}>
                          {(lang) => {
                            const ar = lang === "ar";
                            return (
                              <div lang={lang} dir={ar ? "rtl" : "ltr"}>
                                <a href={r.href || "/" + r.alias + ":" + r.num}>
                                  <strong>
                                    {ar
                                      ? (r.shortName || r.alias) +
                                        ":" +
                                        digits(String(r.num))
                                      : r.alias + ":" + r.num}
                                  </strong>
                                </a>
                                <SourceLocation headings={r.context} book={r} arabic={ar} />
                                <CanonicalLocation path={r.canonicalPath} book={r} arabic={ar} />
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    ) : id === "definitions" ? (
                      <details class="hadith-definition" dir="rtl" lang="ar">
                        <summary class="ui-disclosure-summary">{r.matchedText || r.term}</summary>
                        <Show when={r.lexicon}><div class="hadith-definition-lexicon">{r.lexicon}</div></Show>
                        <For each={r.definitions}>
                          {(v) => (
                            <article class="hadith-definition-source">
                              <Show when={v.book}><h4>{v.book}</h4></Show>
                              <p>{v.content}</p>
                            </article>
                          )}
                        </For>
                      </details>
                    ) : (
                      <Explanation
                        entry={r}
                        href={
                          r.href ||
                          d().sharh?.find((v: Row) => v.alias === r.alias)?.href
                        }
                      />
                    )}
                  </div>
                )}
              </For>
              </Show>
            </section>
          </Show>
        );}}
      </For>
    </div>
  );
}

function HadithDisclosure(p: {
  title: string; arabic: string; open?: boolean; children: JSX.Element;
  onActivate?: JSX.EventHandler<HTMLElement, MouseEvent>;
  onToggle: (open: boolean) => void;
}) {
  const [ready, setReady] = createSignal(false);
  onMount(() => setReady(true));
  return (
    <details class="reminder-details" open={p.open} onToggle={e => p.onToggle(e.currentTarget.open)}>
      <summary inert={!ready()} aria-disabled={!ready()} onClick={p.onActivate}>
        <strong>{p.title}</strong>
        <span lang="ar" dir="rtl">{p.arabic}</span>
        <Icon name="chevron-down" />
      </summary>
      {p.children}
    </details>
  );
}

export function ReminderDetails(p: { item: Row; initiallyOpen?: boolean }) {
  const [opened, setOpened] = createSignal(!!p.initiallyOpen);
  const [details, { refetch }] = createResource(
    () =>
      opened() &&
      "/pages/" + p.item.alias + ":" + (p.item.displayNumber ?? p.item.num),
    async (path) => {
      try {
        return { data: await load(path) };
      } catch {
        return { error: "Hadith details could not load." };
      }
    },
  );
  return (
    <HadithDisclosure title="Hadith details" arabic="تفاصيل الحديث" open={p.initiallyOpen}
      onToggle={open => { if (open) setOpened(true); }}>
      <Show when={details.loading}>
        <p role="status">Loading…</p>
      </Show>
      <FeedbackMessage error message={details()?.error} retry={() => refetch()} />
      <Show when={details()?.data}>
        {(data) => <HadithDetails data={data()} reminder />}
      </Show>
    </HadithDisclosure>
  );
}

import { SharhLanguageColumns } from "../sharh/sharh-language-columns";
import type { ColumnLanguage } from "./language-columns";
import { ContentShare } from "./content-share";
import {
  For,
  Show,
  Suspense,
  createResource,
  createSignal,
  onMount,
  onCleanup,
} from "solid-js";
import { Icon } from "../../shell/unlocked-shell";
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
      data.explanations?.filter((r: Row) => r.text || r.text_en),
    ],
    ["definitions", "Definitions", data.definitions],
    ["similar", "Similar Hadiths", data.similar],
  ] as const;
}

function ExplanationBody(p: {
  lang: string;
  body: string;
  id: string;
  expanded: boolean;
  toggle: () => void;
  controls: string;
}) {
  let content!: HTMLDivElement;
  const [long, setLong] = createSignal(false);
  onMount(() => {
    const observer = new ResizeObserver(() => {
      if (!p.expanded) setLong(content.scrollHeight > content.clientHeight + 1);
    });
    observer.observe(content);
    onCleanup(() => observer.disconnect());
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
        <PassageText prefix={p.id} lang={p.lang} body={p.body} />
      </div>
      <Show when={long() || p.expanded}>
        <button
          class="btn btn-link"
          aria-controls={p.controls}
          aria-expanded={p.expanded}
          onClick={p.toggle}
        >
          {ar
            ? p.expanded
              ? "أقل..."
              : "مزيد..."
            : p.expanded
              ? "Less..."
              : "More..."}{" "}
          <Icon name={p.expanded ? "chevron-up" : "chevron-down"} />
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
          <ExplanationBody lang={lang} body={lang === "en" ? p.entry.text_en : p.entry.text}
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
  return (
    <div class="hadith-details">
      <For
        each={metadataSections(d()).filter(
          ([id]) => !p.reminder || (id !== "also" && id !== "similar"),
        )}
      >
        {([id, title, entries]) => (
          <Show when={entries?.length}>
            <section id={id} class="hadith-metadata">
              <div class="passage-heading">
                <h2>{title}</h2>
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
              <Show when={id === "narrators" && d().isnad}>
                <p dir="rtl" lang="ar" innerHTML={html(d().isnad)} />
              </Show>
              <Show when={id === "similar"}>
                <p class="hadith-reference-index">
                  <For
                    each={Object.entries(
                      Object.groupBy(entries as Row[], (r) => String(r.alias)),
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
              <For each={entries}>
                {(r, index) => (
                  <div>
                    {id === "grades" ? (
                      <div class="passage-heading hadith-grade-opinion">
                        <Show
                          when={r.grade_en && (r.grader_en || r.shortName_en)}
                        >
                          <span lang="en">
                            {r.grade_en} (<span class="hadith-grader">{r.grader_en || r.shortName_en}</span>)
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
                          {r.grade} (
                          <Show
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
                          </Show>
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
                          <Show when={index() + 1 < entries.length}>
                            <span>{r.formula}</span>
                          </Show>
                        </div>
                      </div>
                    ) : id === "also" ? (
                      <div
                        class="passage-heading hadith-parallel-reference"
                        classList={{ "hadith-parallel-divider": entries.length > 1 }}
                      >
                        <For each={["en", "ar"]}>
                          {(lang) => {
                            const ar = lang === "ar",
                              suffix = ar ? "" : "_en";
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
                                <div>
                                  <For each={r.context}>
                                    {(h, i) => (
                                      <>
                                        {i() ? (ar ? " في " : " in ") : "§ "}
                                        <a
                                          href={h.href}
                                          title={h["title" + suffix]}
                                        >
                                          {h["title" + suffix]}
                                        </a>
                                      </>
                                    )}
                                  </For>
                                </div>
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
                    ) : id === "similar" ? (
                      <HadithCard similar book={r} item={r} />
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
            </section>
          </Show>
        )}
      </For>
    </div>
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
    <details
      class="reminder-details"
      open={p.initiallyOpen}
      onToggle={(e) => {
        if (e.currentTarget.open) setOpened(true);
      }}
    >
      <summary>
        <strong>Hadith details</strong>
        <span lang="ar" dir="rtl">
          تفاصيل الحديث
        </span>
        <Icon name="chevron-down" />
      </summary>
      <Show when={details.loading}>
        <p role="status">Loading…</p>
      </Show>
      <Show when={details()?.error}>
        <p role="alert">
          {details()?.error} <button onClick={() => refetch()}>Retry</button>
        </p>
      </Show>
      <Show when={details()?.data}>
        {(data) => <HadithDetails data={data()} reminder />}
      </Show>
    </details>
  );
}

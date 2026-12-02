import { PageMetadata } from "../../shared/page-metadata";
import { ReviewNotice } from "./review-notice";
import { DialogHeading } from "../../shared/dialog-heading";
import { FilterSearch } from "../../shared/filter-search";
import { MudhakkirHelp } from "./mudhakkir-help";
import { MudhakkirLanding } from "./mudhakkir-landing";
import "./mudhakkir.css";
import "./practice.css";

import {
  createEffect,
  on,
  createMemo,
  createSignal,
  For,
  onMount,
  onCleanup,
  Show,
} from "solid-js";
import { useLocation } from "@solidjs/router";
import { auth, db, json, type Row } from "../../shared/data";
import { SettingsReview } from "../settings/settings-review";
import { readPreferences, savePreferences } from "../settings/preferences";
import { ReviewLauncher } from "./review-launcher";
import {
  memory,
  openNext,
  reviewAction,
  sessionPath,
  stages,
  startReview,
} from "./review-session";

const activeStages = Object.keys(stages).filter((state) => state !== "later");
function activeCount(group: Row) {
  return activeStages.reduce(
    (sum, state) => sum + Number(group.counts?.[state] || 0),
    0,
  );
}
function groupState(group: Row) {
  const total = Number(group.member_count ?? activeCount(group));
  if (!activeCount(group)) return "later";
  return (
    activeStages.find((state) => Number(group.counts?.[state]) === total) ||
    "mixed"
  );
}
function normalize(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
}
function duration(seconds: number) {
  if (seconds < 60) return seconds + (seconds === 1 ? " second" : " seconds");
  const minutes = Math.round(seconds / 60);
  return minutes + (minutes === 1 ? " minute" : " minutes");
}
function Activity(p: { stats: Row }) {
  const [day, setDay] = createSignal("");
  const [pinned, setPinned] = createSignal("");
  const days = createMemo(() => {
    const activity = new Map<string, Row>(
      (p.stats.activity || []).map((r: Row) => [r.date, r]),
    );
    const date = new Date(p.stats.today + "T12:00:00");
    if (!Number.isFinite(+date)) return [];
    date.setDate(date.getDate() - 364 - date.getDay());
    const maximum = Math.max(
      1,
      ...Array.from(activity.values(), (row) => Number(row.reviews) || 0),
    );
    const list = [];
    for (let i = 0; i < 371; i++, date.setDate(date.getDate() + 1)) {
      const key = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
      ].join("-");
      if (key > p.stats.today) break;
      const count = Number(activity.get(key)?.reviews) || 0;
      const seconds = Number(activity.get(key)?.seconds) || 0;
      const detail =
        date.toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        }) +
        " · " +
        (count
          ? count +
            (count === 1 ? " āyah" : " āyāt") +
            " reviewed in " +
            duration(seconds) +
            " (" +
            Math.round(seconds / count) +
            "s/āyah)"
          : "No reviews");
      list.push({ key, detail, level: Math.ceil((4 * count) / maximum) });
    }
    return list;
  });
  return (
    <section class="mudhakkir-activity">
      <div class="mudhakkir-activity-heading">
        <h2>Mudhakkir activity</h2>
        <p>
          Studied {p.stats.studied_today || 0} āyāt in{" "}
          {duration(p.stats.seconds_today || 0)} today (
          {p.stats.seconds_per_card_today || 0}s/āyah)
        </p>
      </div>
      <div
        class="mudhakkir-heatmap"
        onMouseLeave={() => setDay(pinned())}
        ref={(el) => queueMicrotask(() => (el.scrollLeft = el.scrollWidth))}
      >
        <For each={days()}>
          {(d) => {
            const label = d.detail;
            return (
              <button
                aria-label={label}
                title={label}
                tabIndex={d.key === p.stats.today ? 0 : -1}
                onKeyDown={(e) => {
                  const delta = (
                    {
                      ArrowLeft: -7,
                      ArrowRight: 7,
                      ArrowUp: -1,
                      ArrowDown: 1,
                    } as Record<string, number>
                  )[e.key];
                  if (!delta) return;
                  e.preventDefault();
                  const buttons = Array.from(
                    e.currentTarget.parentElement!.querySelectorAll("button"),
                  );
                  const next =
                    buttons[
                      Math.max(
                        0,
                        Math.min(
                          buttons.length - 1,
                          buttons.indexOf(e.currentTarget) + delta,
                        ),
                      )
                    ];
                  e.currentTarget.tabIndex = -1;
                  next.tabIndex = 0;
                  next.focus();
                }}
                data-count={d.level}
                aria-pressed={pinned() === label}
                onFocus={() => setDay(label)}
                onMouseEnter={() => setDay(label)}
                onClick={() => {
                  setPinned(label);
                  setDay(label);
                }}
              />
            );
          }}
        </For>
      </div>
      <small aria-live="polite">
        {day() || "Hover over or tap a day to see its review activity."}
      </small>
      <div class="mudhakkir-statistics">
        <span>
          Daily average <b>{p.stats.daily_average ?? 0} āyāt</b>
        </span>
        <span>
          Days learned <b>{p.stats.days_learned_percent ?? 0}%</b>
        </span>
        <span>
          Longest streak <b>{p.stats.longest_streak ?? 0} days</b>
        </span>
        <span>
          Current streak <b>{p.stats.current_streak ?? 0} days</b>
        </span>
      </div>
    </section>
  );
}
export default function Memorizer() {
  const loc = useLocation(),
    params = () => new URLSearchParams(loc.search);
  const [signed, setSigned] = createSignal(false),
    [progress, setProgress] = createSignal<Row>(),
    [sessions, setSessions] = createSignal<Row[]>([]),
    [stats, setStats] = createSignal<Row>();
  const requested = params().get("status") || "";
  const [stage, setStage] = createSignal(
      requested === "new"
        ? "learning"
        : ["due_today", ...activeStages].includes(requested)
          ? requested
          : "",
    ),
    [search, setSearch] = createSignal(""),
    [sort, setSort] = createSignal("page_number"),
    [direction, setDirection] = createSignal(1);
  const action = reviewAction();
  const active = () => sessions().find((s) => s.is_active);
  async function refresh() {
    const [p, s, t] = await Promise.all([
      memory("/progress/groups"),
      memory("/review/sessions/open"),
      memory(
        "/review/stats?days=365&timezone=" +
          encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone),
      ),
    ]);
    setProgress(p);
    setSessions(s.sessions);
    setStats(t.stats);
  }
  const [startingReview, setStartingReview] = createSignal(false);
  async function regular(fresh = false) {
    setStartingReview(true);
    try {
      if (fresh) return await startReview({ mode: "regular" });

      const { session } = await memory("/review/sessions/active");
      if (session) await openNext(session.session_id);
      else await startReview({ mode: "regular" });
    } catch (error) {
      setStartingReview(false);
      throw error;
    }
  }
  onMount(() => {
    setSigned(!!auth());
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setStartingReview(false);
    };
    window.addEventListener("pageshow", restore);
    onCleanup(() => window.removeEventListener("pageshow", restore));
    if (requested === "new")
      history.replaceState(
        history.state,
        "",
        location.href.replace(/([?&]status=)new(?=&|$)/, "$1learning"),
      );
  });
  createEffect(
    on(
      () => (signed() && !params().has("help") ? loc.search : null),
      (search) => {
        if (search === null) return;
        const routeParams = new URLSearchParams(search);
        void action.run(async () => {
          for (const entry of await db.reviews
            .where("owner")
            .equals(auth()!.uid)
            .toArray()) {
            if (!entry.pending) continue;
            if (entry.session_id)
              await memory(
                "/ayahs/" + entry.ref.replace(":", "/") + "/reviews",
                "POST",
                entry,
              );
            else
              await json(
                "/study/practice/" + entry.attempt_token,
                "PUT",
                entry,
              );
            await db.reviews.update(entry.attempt_token, { pending: false });
          }
          if (routeParams.has("start") || routeParams.has("reset"))
            await regular(true);
          else if (routeParams.has("continue")) await regular();
          else await refresh();
        });
      },
    ),
  );
  function filter(s: string) {
    const next = stage() === s ? "" : s;
    setStage(next);
    const url = new URL(location.href);
    if (next) url.searchParams.set("status", next);
    else url.searchParams.delete("status");
    history.replaceState(history.state, "", url);
  }
  const groups = createMemo(() => {
    const key = sort(),
      term = normalize(search());
    const juz = term.match(/^(?:juz['’]?|جزء)\s*(\d{1,2})$/u);
    const sorted = (progress()?.groups || []).filter(
      (g: Row) =>
        (!juz ||
          g.juz_numbers?.some((n: number) => Number(n) === Number(juz[1]))) &&
        (!stage() ||
          (stage() === "due_today" ? g.due_count : g.counts?.[stage()]) > 0) &&
        normalize(
          [
            g.unit_label,
            "page " + g.page_number,
            g.start_reference,
            g.surah_name,
            g.surah_number,
            g.opening_arabic,
            g.opening_searchable,
            ...(g.juz_numbers || []).map((n: number) => "juz " + n),
            g.surah_alternate_names,
            ...Object.keys(g.counts || {})
              .filter((s) => g.counts[s])
              .map((s) => stages[s]),
          ].join(" "),
        ).includes(juz ? "" : term),
    );
    const value = (g: Row) => {
      if (key === "state") return activeStages.findIndex((s) => g.counts?.[s]);
      if (key === "start_reference") {
        const [surah, ayah] = String(g.start_reference).split(":").map(Number);
        return surah * 1000 + ayah;
      }
      if (key === "next_review_at")
        return g[key] ? Date.parse(g[key]) : Infinity;
      return g[key] == null ? Infinity : Number(g[key]);
    };
    return sorted.sort(
      (a: Row, b: Row) =>
        direction() * (value(a) - value(b)) || a.page_number - b.page_number,
    ) as Row[];
  });
  const bySurah = createMemo(() => {
    const chapters = new Map<number, Row[]>();
    for (const group of groups()) {
      const number = Number(group.surah_number || group.start_surah_number);
      if (!chapters.has(number)) chapters.set(number, []);
      chapters.get(number)!.push(group);
    }
    return [...chapters].sort(([a], [b]) => a - b);
  });
  function practiceLink(g: Row) {
    if (stage() === "learning" && g.stage_start_references?.learning)
      return (
        "/quran/page/" +
        (g.stage_start_pages?.learning || g.page_number) +
        "?memorize&learningRef=" +
        encodeURIComponent(g.stage_start_references.learning)
      );
    return "/quran/page/" + g.page_number + "?memorize";
  }
  function visibleCount(units: Row[]) {
    return units.reduce(
      (sum, g) =>
        sum +
        (stage() === "due_today"
          ? Number(g.due_count || 0)
          : stage()
            ? Number(g.counts?.[stage()] || 0)
            : activeCount(g)),
      0,
    );
  }
  let openSurah!: () => void;
  let settingsDialog!: HTMLDialogElement;
  const [preferences, setPreferences] = createSignal<Row>(),
    [settingsNotice, setSettingsNotice] = createSignal("");
  const settingsAction = reviewAction();
  async function refreshSettings() {
    setPreferences((await readPreferences()).memorization || {});
  }
  const columns = [
    ["Unit", "page_number"],
    ["State", "state"],
    ["Starting ayah", "start_reference"],
    ["Next review", "next_review_at"],
    ["Reviews", "review_count"],
    ["Difficulty", "average_difficulty"],
    ["Stability", "average_stability"],
  ];
  return (
    <main
      class={
        signed() && !params().has("help")
          ? "mudhakkir-home"
          : params().has("help") ? "mudhakkir-help ui-narrow-page ux-system" : "mudhakkir-landing"
      }
    >
      <PageMetadata title="Mudhakkir: Keep your Quran hifz fresh" path={params().has("help") ? "/quran/review?help" : "/quran/review"}
        description={params().has("help") ? "Memorize the Quran ayah by ayah with focused Mushaf practice, adaptive spaced repetition, review scheduling, and progress tracking." : "View your Quran memorization progress, due ayat, recent activity, and adaptive review schedule."} />
      <Show
        when={signed() && !params().has("help")}
        fallback={params().has("help") ? <MudhakkirHelp signed={signed()} /> : <MudhakkirLanding signed={signed()} />}
      >
        <header class="mudhakkir-dashboard-heading">
          <div>
            <h1 class="ux-page-title mb-1">Memorization Progress</h1>
            <p>
              Track every memorized āyah, see what is due now, and begin a
              guided review. Progress is organized by surah and Mushaf page.
            </p>
          </div>
          <div class="mudhakkir-launch-actions">
            <button
              class="btn btn-sm btn-outline-secondary mudhakkir-secondary-action"
              aria-label="Mudhakkir settings"
              title="Mudhakkir settings"
              onClick={() => {
                settingsDialog.showModal();
                setSettingsNotice("");
                void settingsAction.run(refreshSettings);
              }}
            >
              <i class="bi bi-gear" aria-hidden="true" />{" "}
              <span>Mudhakkir settings</span>
            </button>
            <dialog
              class="ui-dialog mudhakkir-dashboard-dialog mudhakkir-settings-dialog"
              ref={settingsDialog}
              aria-label="Mudhakkir settings"
            >
              <DialogHeading bootstrap onClose={() => settingsDialog.close()}>Mudhakkir settings</DialogHeading>
              <div class="modal-body">
                <Show when={preferences()}>
                  {(prefs) => (
                    <SettingsReview
                      close={() => settingsDialog.close()}
                      prefs={prefs()}
                      disabled={settingsAction.busy()}
                      indexText={() => {}}
                      advanced={false}
                      refresh={refreshSettings}
                      save={(fields) =>
                        void settingsAction.run(async () => {
                          const saved = await savePreferences(
                            "memorization",
                            fields,
                          );
                          setPreferences(saved.memorization);
                          setSettingsNotice("Saved.");
                          await refresh();
                        })
                      }
                    />
                  )}
                </Show>
                <p role="status">
                  {settingsAction.message() || settingsNotice()}
                </p>
              </div>
            </dialog>
            <a
              class="btn btn-sm btn-outline-secondary mudhakkir-secondary-action"
              aria-label="How Quran memorization works"
              title="How it works"
              href="/quran/review?help"
            >
              <i class="bi bi-info-circle" aria-hidden="true" />{" "}
              <span>How it works</span>
            </a>
            <ReviewLauncher mode="onboarding" label="Get Started" />
            <ReviewLauncher
              mode="surah"
              label="Surah Review"
              bindOpen={(open) => (openSurah = open)}
            />
            <div class="dropdown">
              <button
                class="btn btn-primary btn-sm dropdown-toggle"
                data-bs-toggle="dropdown"
                aria-expanded="false"
                disabled={action.busy() || startingReview()}
              >
                {active() ? "Continue Mudhakkir" : "Start Review"}
              </button>
              <div class="dropdown-menu dropdown-menu-end">
                <button
                  class="dropdown-item"
                  onClick={() => action.run(() => regular())}
                >
                  <i class="bi bi-arrow-repeat me-2" aria-hidden="true" />
                  {active()?.session_mode === "page"
                    ? "Continue Page " +
                      active()!.review_page_number +
                      " Mudhakkir"
                    : active()?.session_mode === "surah"
                      ? "Continue " +
                        (active()!.surah_name ||
                          "Surah " + active()!.review_surah_number) +
                        " Mudhakkir"
                      : "Regular Review"}
                </button>
                <button class="dropdown-item" onClick={() => openSurah()}>
                  <i class="bi bi-book me-2" aria-hidden="true" />
                  Surah Review
                </button>
              </div>
            </div>
          </div>
        </header>
        <Show when={startingReview()}>
          <ReviewNotice>Starting your review…</ReviewNotice>
        </Show>
        <p role="status">
          {action.message() ||
            (params().has("complete")
              ? "You completed this review session."
              : params().has("paused")
                ? "Your review is paused."
                : params().has("ended")
                  ? "Review ended. Completed reviews remain saved."
                  : "")}
        </p>
        <Show when={action.message()}>
          <button onClick={() => action.run(refresh)}>Reload progress</button>
        </Show>
        <Show when={sessions().length}>
          <section>
            <div class="mudhakkir-activity-heading">
              <h2>Your review sessions</h2>
              <small>Resume or end a session</small>
            </div>
            <For each={sessions()}>
              {(s) => (
                <div class="mudhakkir-session">
                  <div class="mudhakkir-session-details">
                    <strong>
                      {s.session_mode === "page"
                        ? "Mushaf Page " + s.review_page_number
                        : s.session_mode === "surah"
                          ? s.surah_name || "Surah " + s.review_surah_number
                          : s.session_mode === "passage"
                            ? "Passage Review"
                            : "Regular Review"}
                    </strong>
                    <span class="badge text-bg-secondary ms-1">
                      {s.is_active
                        ? "Active"
                        : s.paused_at
                          ? "Paused " +
                            new Date(s.paused_at).toLocaleDateString()
                          : "Paused"}{" "}
                    </span>
                    <small class="d-block text-muted">
                      {s.session_mode === "page"
                        ? "Single Mushaf page"
                        : s.session_mode === "surah"
                          ? s.review_page_limit === 0
                            ? "Regular scheduled review"
                            : "All āyāt"
                          : s.session_mode === "passage"
                            ? "Study passage"
                            : "Scheduled session"}{" "}
                      · {s.remaining_count}{" "}
                      {Number(s.remaining_count) === 1 ? "āyah" : "āyāt"}{" "}
                      remaining
                    </small>
                  </div>
                  <button
                    class="btn btn-primary btn-sm"
                    disabled={action.busy()}
                    onClick={() =>
                      action.run(async () => {
                        if (!s.is_active)
                          await memory(
                            sessionPath(s.session_id) + "/resume",
                            "POST",
                          );
                        await openNext(s.session_id);
                      })
                    }
                  >
                    Resume
                  </button>
                  <button
                    class="btn btn-outline-danger btn-sm"
                    disabled={action.busy()}
                    onClick={() =>
                      action.run(async () => {
                        if (
                          confirm(
                            "End this review session? Completed reviews will remain saved.",
                          )
                        ) {
                          await memory(
                            sessionPath(s.session_id) + "/end",
                            "POST",
                          );
                          await refresh();
                        }
                      })
                    }
                  >
                    End
                  </button>
                </div>
              )}
            </For>
          </section>
        </Show>
        <Show when={stats()}>{(s) => <Activity stats={s()} />}</Show>
        <div class="mudhakkir-stage-filters">
          <For each={Object.entries({ due_today: "Due now", ...stages })}>
            {([s, label]) => (
              <button
                class={"mudhakkir-stage-" + s}
                title={
                  s === "later"
                    ? "Untouched ayat are counted here but are not listed"
                    : undefined
                }
                disabled={s === "later"}
                aria-pressed={stage() === s}
                onClick={() => filter(s)}
              >
                {label}
                <strong>{progress()?.progress?.[s] ?? "—"}</strong>
              </button>
            )}
          </For>
        </div>
        <FilterSearch
          label="Filter memorization progress"
          placeholder="Filter by page, Juz, Surah, state, or Arabic text"
          value={search()}
          onChange={setSearch}
        />
        <Show when={groups().length > 0}>
          <p class="small text-muted my-2" role="status">
            {bySurah().length} {bySurah().length === 1 ? "surah" : "surahs"}{" "}
            with {groups().length} memorization{" "}
            {groups().length === 1 ? "unit" : "units"}, covering{" "}
            {visibleCount(groups())}{" "}
            {visibleCount(groups()) === 1 ? "āyah" : "āyāt"}.
          </p>
        </Show>
        <Show
          when={groups().length}
          fallback={
            <p>
              {progress()
                ? "No memorization groups match this view."
                : action.busy()
                  ? "Loading ayah progress…"
                  : ""}
            </p>
          }
        >
          <div class="table-responsive">
            <table class="table table-hover align-middle mudhakkir-progress-table">
              <thead>
                <tr>
                  <For each={columns}>
                    {([label, key]) => (
                      <th
                        aria-sort={
                          sort() !== key
                            ? "none"
                            : direction() === 1
                              ? "ascending"
                              : "descending"
                        }
                      >
                        <button
                          onClick={() => {
                            setDirection(sort() === key ? -direction() : 1);
                            setSort(key);
                          }}
                        >
                          {label}{" "}
                          <span aria-hidden="true">
                            {sort() === key
                              ? direction() === 1
                                ? "↑"
                                : "↓"
                              : ""}
                          </span>
                        </button>
                      </th>
                    )}
                  </For>
                </tr>
              </thead>
              <For each={bySurah()}>
                {([number, units]) => (
                  <tbody>
                    <tr class="mudhakkir-surah-heading">
                      <th colspan={7} scope="rowgroup">
                        <span class="ux-pill">{number}</span>{" "}
                        {units[0].surah_name}{" "}
                        <small>
                          {units.some((g) => g.group_type === "surah")
                            ? "Whole surah"
                            : units.length +
                              " " +
                              (units.length === 1 ? "page" : "pages")}{" "}
                          · {visibleCount(units)}{" "}
                          {visibleCount(units) === 1 ? "āyah" : "āyāt"}
                        </small>
                      </th>
                    </tr>
                    <For each={units}>
                      {(g) => (
                        <tr class="mudhakkir-progress-unit">
                          <td data-label="Unit">
                            <a href={practiceLink(g)}>
                              {g.group_type === "surah"
                                ? "Whole surah"
                                : "Page " + g.page_number}
                            </a>
                          </td>
                          <td data-label="State">
                            <div class="dropdown">
                              <button
                                type="button"
                                class={
                                  "ux-pill mudhakkir-group-state mudhakkir-stage-" +
                                  groupState(g)
                                }
                                data-bs-toggle="dropdown"
                                data-bs-config='{"popperConfig":{"strategy":"fixed"}}'
                                aria-expanded="false"
                                aria-label={
                                  "Change state for " +
                                  (g.unit_label || "page " + g.page_number) +
                                  ", current state: " +
                                  (stages[groupState(g)] || "Mixed")
                                }
                                disabled={action.busy()}
                              >
                                <span
                                  class="quran-practice-state-dot"
                                  aria-hidden="true"
                                />
                                {stages[groupState(g)] || "Mixed"} ·{" "}
                                {g.active_ayah_count ?? activeCount(g)}
                                <i
                                  class="bi bi-chevron-down"
                                  aria-hidden="true"
                                />
                              </button>
                              <div class="dropdown-menu">
                                <For each={["core", "suspended", "later"]}>
                                  {(state) => (
                                    <button
                                      type="button"
                                      class={
                                        "dropdown-item mudhakkir-state-option mudhakkir-stage-" +
                                        state
                                      }
                                      aria-pressed={state === groupState(g)}
                                      onClick={() => {
                                        if (state === groupState(g)) return;
                                        void action.run(async () => {
                                          await memory(
                                            "/progress/groups/state",
                                            "PUT",
                                            {
                                              group_key: g.group_key,
                                              lifecycle_state: state,
                                            },
                                          );
                                          await refresh();
                                        });
                                      }}
                                    >
                                      <span
                                        class="quran-practice-state-dot"
                                        aria-hidden="true"
                                      />
                                      {stages[state]}
                                      <Show when={state === groupState(g)}>
                                        <i
                                          class="bi bi-check"
                                          aria-hidden="true"
                                        />
                                      </Show>
                                    </button>
                                  )}
                                </For>
                              </div>
                            </div>
                          </td>
                          <td data-label="Starting ayah">
                            <span lang="ar" dir="rtl">
                              {String(g.opening_arabic || "—")
                                .split(/\s+/)
                                .slice(0, 4)
                                .join(" ")}
                              {String(g.opening_arabic || "").split(/\s+/)
                                .length > 4
                                ? " …"
                                : ""}
                            </span>{" "}
                            {g.juz_numbers?.length
                              ? "Juz " + g.juz_numbers.join(", ") + " · "
                              : ""}
                            {g.start_reference}
                          </td>
                          <td data-label="Next review">
                            {g.due_count
                              ? g.due_count > 1
                                ? "Due now (" + g.due_count + ")"
                                : "Due now"
                              : g.next_review_at
                                ? new Date(
                                    g.next_review_at,
                                  ).toLocaleDateString()
                                : "—"}
                          </td>
                          <td data-label="Reviews">{g.review_count}</td>
                          <td data-label="Difficulty">
                            {g.average_difficulty == null
                              ? "—"
                              : Number(g.average_difficulty).toFixed(1)}
                          </td>
                          <td data-label="Stability">
                            {g.average_stability == null
                              ? "—"
                              : Number(g.average_stability).toFixed(1) + "d"}
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                )}
              </For>
            </table>
          </div>
        </Show>
      </Show>
    </main>
  );
}

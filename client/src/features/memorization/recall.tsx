import { useLocation } from "@solidjs/router";
import { createSignal, For, onMount, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { Icon } from "../../shell/unlocked-shell";
import reviewCore, { type ReviewGrade } from "@hadithdb/quran-review-core";
import { auth, type Row } from "../../shared/data";
import { memory, openNext, reviewAction, sessionPath } from "./review-session";
import { GuideDialog } from "./memorization-guide";
import { promptGoogleSignIn } from "../account/google-sign-in";

export function createRecall(
  reference: string,
  prepare: (refs: string[]) => Promise<void>,
) {
  const loc = useLocation();
  const action = reviewAction();
  const [attempt, setAttempt] = createSignal<Row>();
  const [revealed, setRevealed] = createSignal(false),
    [guest, setGuest] = createSignal(false);
  const [status, setStatus] = createSignal("");
  const [gradeNotice, setGradeNotice] = createSignal("");
  const disabled = () => action.busy() || !attempt() || !!gradeNotice();
  let firstGrade: HTMLButtonElement | undefined;
  let revealButton: HTMLButtonElement | undefined;
  function reveal() {
    action.clearMessage();
    setRevealed(true);
    setStatus(
      (targets().length > 1 ? "Passage" : "Āyah") +
        " revealed. Grade your recall.",
    );
    firstGrade?.focus({ preventScroll: true });
  }
  let started = Date.now();
  async function restore() {
    if (!auth()) {
      setGuest(true);
      return;
    }
    try {
      const data = await memory(
        "/review/active/" +
          reference.replace(":", "/") +
          "/reviewed?day_start=" +
          encodeURIComponent(reviewCore.localDayStart()),
      );
      if (!data.session_id || !data.attempt_token)
        throw Error("Unable to restore this review attempt.");
      await prepare(data.passage?.refs || [reference]);
      setAttempt(data);
      started = Date.now();
    } catch (err: any) {
      if (err.status === 404) location.replace("/quran/review");
      else throw err;
    }
  }
  onMount(() => void action.run(restore));
  const targets = () => (attempt()?.passage?.refs || [reference]) as string[];
  const prefix = () => sessionPath(attempt()!.session_id);
  async function grade(grade: ReviewGrade) {
    const data = attempt();
    if (!data || (!revealed() && grade !== "skip")) return;
    const body = reviewCore.gradeRequestBody({
      grade,
      sessionId: data.session_id,
      attemptToken: data.attempt_token,
      durationSeconds: (Date.now() - started) / 1000,
    });
    setStatus("");
    setGradeNotice(grade === "skip" ? "Skipping…" : "Saving your grade…");
    let result: Row;
    try {
      result = await memory(
        "/ayahs/" + reference.replace(":", "/") + "/reviews",
        "POST",
        body,
      );
    } catch (error) {
      setRevealed(false);
      setGradeNotice("");
      requestAnimationFrame(() => revealButton?.focus({ preventScroll: true }));
      throw error;
    }
    setGradeNotice(result.next_review?.complete ? "Finishing your review…" : "Loading your next ayah…");
    try {
      await openNext(data.session_id, result.next_review);
    } catch {
      location.replace("/quran/review?continue=1");
    }
  }
  async function undo() {
    const result = await memory(prefix() + "/undo", "POST", {
      attempt_token: attempt()!.undoable_review.attempt_token,
    });
    location.assign(
      "/quran/page/" +
        result.ayah.page_number +
        "?review=" +
        result.surah_number +
        ":" +
        result.ayah_number,
    );
  }
  async function manage(operation: string) {
    if (
      operation === "end" &&
      !confirm("End this review session? Completed reviews will remain saved.")
    )
      return;
    await memory(prefix() + "/" + operation, "POST");
    location.assign(
      "/quran/review?" + (operation === "pause" ? "paused" : "ended"),
    );
  }
  const sequence = (r: string) => {
    const [s, a] = r.split(":").map(Number);
    return s * 1000 + a;
  };
  return {
    reference,
    ready: () => !!attempt(),
    targets,
    revealed,
    context: (r: string) =>
      !targets().includes(r) &&
      (sequence(r) < sequence(reference) ||
        !!attempt()?.reviewed_refs?.includes(r)),
    Controls: () => (
      <>
        <Show
          when={!guest()}
          fallback={
            <button class="btn btn-primary" onClick={promptGoogleSignIn}>
              Sign in to restore your review
            </button>
          }
        >
          <fieldset
            class="mudhakkir-session-buttons"
            disabled={disabled()}
            aria-label="Review session actions"
          >
            <button
              class="btn btn-sm btn-outline-secondary"
              onClick={() => action.run(() => manage("pause"))}
            >
              <Icon name="pause-fill" /> Pause Session
            </button>
            <button
              class="btn btn-sm btn-outline-danger"
              onClick={() => action.run(() => manage("end"))}
            >
              <Icon name="stop-fill" /> End Session
            </button>
          </fieldset>
        </Show>
        <section class="mudhakkir-page-summary mudhakkir-session-summary">
          <header>
            <h2>
              Session progress{" "}
              <small>
                {attempt()?.session_progress
                  ? (attempt()!.session_progress.completed ?? 0) +
                    "/" +
                    (attempt()!.session_progress.queued ?? 0) +
                    " āyāt"
                  : ""}
              </small>
            </h2>
            <GuideDialog />
          </header>
          <div class="mudhakkir-state-legend">
            <For
              each={[
                { label: "Again", stage: "again", keys: ["again"] },
                { label: "Learning", stage: "learning", keys: ["learning"] },
                { label: "Hard", stage: "weak", keys: ["weak", "relearning"] },
                { label: "Good", stage: "review", keys: ["memorized"] },
                { label: "Easy", stage: "core", keys: ["core"] },
                { label: "Paused", stage: "suspended", keys: ["paused"] },
              ]}
            >
              {({ label, stage, keys }) => {
                const count = (suffix: string) =>
                  keys.reduce(
                    (sum, k) =>
                      sum +
                      Number(
                        attempt()?.session_progress?.[k + "_" + suffix] || 0,
                      ),
                    0,
                  );
                return (
                  <Show when={count("queued")}>
                    <span class={"ux-pill mudhakkir-stage-" + stage}>
                      {label} {label !== "Again" && count("completed") + "/"}
                      {count("queued")}
                    </span>
                  </Show>
                );
              }}
            </For>
          </div>
          <Show when={new URLSearchParams(loc.search).has("reviewRetry")}>
            <small>One-time retry</small>
          </Show>
          <p role="status">{action.message() || status()}</p>
          <Show when={action.message() && !attempt()}>
            <button
              class="btn btn-sm btn-outline-secondary"
              onClick={() => action.run(restore)}
            >
              Retry
            </button>
          </Show>
        </section>
        <Show when={!guest()}>
          <Portal>
            <fieldset
              disabled={disabled()}
              class="reading-dock mudhakkir-grade-controls"
              dir="ltr"
              lang="en"
              aria-label={"Recall result for Quran " + reference}
            >
              <Show
                when={revealed()}
                fallback={
                  <button
                    class="btn btn-primary"
                    ref={revealButton}
                    onClick={reveal}
                  >
                    Reveal
                  </button>
                }
              >
                <For each={["again", "hard", "good", "easy"] as const}>
                  {(g) => (
                    <button
                      class={
                        "btn btn-" +
                        {
                          again: "dark",
                          hard: "danger",
                          good: "primary",
                          easy: "success",
                        }[g]
                      }
                      ref={(element) => {
                        if (g === "again") firstGrade = element;
                      }}
                      onClick={() => action.run(() => grade(g))}
                    >
                      {g[0].toUpperCase() + g.slice(1)}
                    </button>
                  )}
                </For>
              </Show>
              <button
                class="btn btn-outline-secondary mudhakkir-icon-action"
                aria-label="Undo"
                title="Undo last review grade"
                disabled={!attempt()?.undoable_review}
                onClick={() => action.run(undo)}
              >
                <Icon name="arrow-counterclockwise" />
              </button>
              <button
                class="btn btn-secondary mudhakkir-icon-action"
                aria-label="Skip"
                title="Skip"
                onClick={() => action.run(() => grade("skip"))}
              >
                <Icon name="skip-forward-fill" />
              </button>
              <Show when={action.message()}>
                <span class="mudhakkir-grade-notice" role="status">
                  {action.message()}
                </span>
              </Show>
            </fieldset>
            <Show when={gradeNotice()}>
              <div class="mudhakkir-review-loading" role="status" dir="ltr" lang="en">
                <span class="spinner-border spinner-border-sm" aria-hidden="true" />
                {gradeNotice()}
              </div>
            </Show>
          </Portal>
        </Show>
      </>
    ),
  };
}
export type Recall = ReturnType<typeof createRecall>;

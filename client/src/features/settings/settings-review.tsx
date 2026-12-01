import { createEffect, createSignal, onMount, Show } from "solid-js";
import { json, type Row } from "../../shared/data";

const defaults = {
  reviewLimit: 10,
  learningLimit: 3,
  weakLimit: 3,
  memorizedLimit: 10,
  reviewTimeBudgetMinutes: 0,
  reviewOrder: "due_first",
};
const timing = {
  targetRetention: 0.9,
  learningSpeed: "normal",
  intervalGrowth: "standard",
  lapseRecovery: "standard",
};

export function SettingsReview(p: {
  prefs: Row;
  advanced: boolean;
  close?: () => void;
  indexText: (all: string, advanced: string) => void;
  disabled: boolean;
  save: (values: Row) => void;
  refresh: () => Promise<void>;
}) {
  let form!: HTMLFormElement;
  const [status, setStatus] = createSignal(""),
    [optimizing, setOptimizing] = createSignal(false);
  onMount(() => {
    const text = (root: Element | null) =>
      Array.from(
        root?.querySelectorAll("h3,p,summary,label span,option,a,button") || [],
      )
        .map((el) => el.textContent)
        .join(" ");
    p.indexText(text(form), text(form.querySelector("details")));
  });
  createEffect(() => {
    const values = { ...defaults, ...p.prefs, ...timing, ...p.prefs.fsrs };
    for (const name of [...Object.keys(defaults), ...Object.keys(timing)]) {
      const input = form.elements.namedItem(name) as HTMLInputElement | null;
      if (input) input.value = String(values[name]);
    }
  });
  async function optimize() {
    setOptimizing(true);
    try {
      const result = await json("/memorization/fsrs/optimize", "POST", {});
      await p.refresh();
      setStatus("Personalized from " + result.review_count + " reviews.");
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setOptimizing(false);
    }
  }
  function submit(event: SubmitEvent) {
    event.preventDefault();
    const data = new FormData(form);
    const fields = (schema: Record<string, string | number>) =>
      Object.fromEntries(
        Object.entries(schema).map(([key, value]) => [
          key,
          typeof value === "number"
            ? Number(data.get(key))
            : String(data.get(key)),
        ]),
      );
    p.save({
      ...fields(defaults),
      fsrs: { ...p.prefs.fsrs, ...fields(timing) },
    });
  }
  return (
    <form ref={form} onSubmit={submit}>
      <fieldset disabled={p.disabled || optimizing()}>
        <div class="ux-panel-header">
          <p class="text-muted small mb-0" id="settings-memorization-status">
            Tune review timing and the size of each review session.
          </p>
          <Show when={!p.close}>
            <a class="ux-secondary-action" href="/quran/review">
              <i class="bi bi-bar-chart-line me-1" aria-hidden="true"></i>{" "}
              Memorization Progress
            </a>
          </Show>
        </div>
        <div class="settings-fsrs-card ux-inset-card">
          <div class="d-flex justify-content-between align-items-start gap-2 flex-wrap mb-2">
            <div>
              <h3 class="fs-6 ux-emphasis mb-1">
                <i class="bi bi-arrow-repeat me-1" aria-hidden="true"></i>{" "}
                Spaced repetition settings
              </h3>
              <p class="small text-muted mb-0">
                Tune how often Quran āyāt return for review. Detailed scheduling
                stays automatic.
              </p>
            </div>
            <button
              type="button"
              class="ux-secondary-action"
              disabled={p.disabled}
              onClick={optimize}
            >
              <i class="bi bi-gear me-1" aria-hidden="true"></i> Personalize
              Mudhakkir Timing
            </button>
          </div>
          <div class="ux-field-grid">
            <label class="form-label mb-0">
              <span class="small d-block mb-1">Target Memory Goal</span>
              <select class="form-select form-select-sm" name="targetRetention">
                <option value="0.8">80% relaxed</option>
                <option value="0.85">85% balanced</option>
                <option value="0.9">90% recommended</option>
                <option value="0.92">92% high mastery</option>
                <option value="0.95">95% exam prep</option>
              </select>
            </label>
            <label class="form-label mb-0">
              <span class="small d-block mb-1">Initial Memory Strength</span>
              <select class="form-select form-select-sm" name="learningSpeed">
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
                <option value="fast">Fast</option>
              </select>
            </label>
            <label class="form-label mb-0">
              <span class="small d-block mb-1">
                Mudhakkir Interval Multiplier
              </span>
              <select class="form-select form-select-sm" name="intervalGrowth">
                <option value="conservative">Conservative</option>
                <option value="standard">Standard</option>
                <option value="aggressive">Aggressive</option>
              </select>
            </label>
            <label class="form-label mb-0">
              <span class="small d-block mb-1">Lapse Recovery Speed</span>
              <select class="form-select form-select-sm" name="lapseRecovery">
                <option value="mild">Mild</option>
                <option value="standard">Standard</option>
                <option value="strict">Strict</option>
              </select>
            </label>
          </div>
          <p class="small text-muted mt-2 mb-0" role="status">
            {status() ||
              "Personalize after at least 100 reviews, then about once a month as your history grows."}
          </p>
        </div>
        <div class="settings-review-session mt-3">
          <div class="mb-2">
            <h3 class="fs-6 ux-emphasis mb-1">Mudhakkir session</h3>
            <p class="small text-muted mb-0">
              The app determines when each āyah is due. These controls determine
              how much work enters one session.
            </p>
          </div>
          <div class="ux-field-grid">
            <label class="form-label mb-0">
              <span class="small d-block mb-1">Maximum ayat per session</span>
              <input
                class="form-control form-control-sm"
                type="number"
                min="1"
                max="200"
                name="reviewLimit"
              />
            </label>
            <label class="form-label mb-0">
              <span class="small d-block mb-1">Optional time budget</span>
              <span class="input-group input-group-sm">
                <input
                  class="form-control"
                  type="number"
                  min="0"
                  max="240"
                  name="reviewTimeBudgetMinutes"
                />
                <span class="input-group-text">minutes</span>
              </span>
            </label>
          </div>
          <details
            open={p.advanced}
            class="settings-advanced-review mt-3 ux-inset-card"
          >
            <summary>
              <span class="settings-limits-label">
                <strong>Advanced session limits</strong>
                <small>Category caps and queue order</small>
              </span>
              <span class="ux-text-action" aria-hidden="true">
                <span class="settings-limits-show">Show</span>
                <span class="settings-limits-hide">Hide</span>
              </span>
            </summary>
            <p class="small text-muted mt-3 mb-2">
              Each category cap is applied within the overall ayat limit. The
              Hard limit includes both fragile āyāt and previously Good āyāt
              recovering after Again.
            </p>
            <div class="ux-field-grid">
              <label class="form-label mb-0">
                <span class="small d-block mb-1">Maximum Learning ayat</span>
                <input
                  class="form-control form-control-sm"
                  type="number"
                  min="1"
                  max="50"
                  name="learningLimit"
                />
              </label>
              <label class="form-label mb-0">
                <span class="small d-block mb-1">Maximum Hard ayat</span>
                <input
                  class="form-control form-control-sm"
                  type="number"
                  min="1"
                  max="50"
                  name="weakLimit"
                />
              </label>
              <label class="form-label mb-0">
                <span class="small d-block mb-1">Maximum Good ayat</span>
                <input
                  class="form-control form-control-sm"
                  type="number"
                  min="1"
                  max="200"
                  name="memorizedLimit"
                />
              </label>
              <label class="form-label mb-0">
                <span class="small d-block mb-1">Order within each queue</span>
                <select class="form-select form-select-sm" name="reviewOrder">
                  <option value="due_first">Oldest due first</option>
                  <option value="quran_order">Quran order</option>
                  <option value="random">Random</option>
                </select>
              </label>
            </div>
          </details>
        </div>
        <div class="d-flex justify-content-end align-items-center gap-2 mt-3">
          <Show when={p.close}>
            <button type="button" class="ux-secondary-action" onClick={p.close}>
              Close
            </button>
          </Show>
          <button type="submit" class="ux-primary-action" disabled={p.disabled}>
            Save Quran Memorization
          </button>
        </div>
      </fieldset>
    </form>
  );
}

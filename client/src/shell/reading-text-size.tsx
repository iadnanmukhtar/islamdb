import { createEffect, createSignal, createUniqueId, onCleanup } from "solid-js";
import { useBookPagination } from "../features/reader/book-pagination";
import { introductionReadingAnchor, keepIntroductionPosition } from "../features/reader/introduction-position";
import { createTextSize, type TextSize } from "../features/reader/text-size";
import { Icon } from "../shared/icon";
import "./reading-text-size.css";

// Apply saved preferences even when the audio player replaces the dock.
export function createReadingTextSize() {
  const pagination = useBookPagination();
  const site = createTextSize({
    label: "Site text size", key: "unlocked-text-size", min: 14, max: 24, step: 1, default: 18,
  });
  const passage = createTextSize({
    label: "Passage text size", key: "hadithdb_content_font_size", min: 85, max: 125, step: 5, default: 100,
    storedAsScale: true,
  });
  createEffect(() => document.documentElement.style.setProperty("--site-font-scale", String(site.scale())));
  createEffect(() => keepIntroductionPosition(introductionReadingAnchor(), () => {
    document.documentElement.style.setProperty("--chapter-font-scale", String(passage.scale()));
  }));
  return () => {
    const page = pagination?.page();
    return page?.textSize ?? (page?.chapterReader ? passage : site);
  };
}

type Props = {
  setting: TextSize;
  labels: {smaller:string; larger:string; reset:string};
};

export function ReadingTextSize(p: Props) {
  const percent = () => Math.round(100 * p.setting.scale()) + "%";
  const id = createUniqueId();
  const [open, setOpen] = createSignal(false);
  let trigger!: HTMLButtonElement, panel!: HTMLDivElement, slider!: HTMLInputElement;
  // Browsers clamp a range's value as soon as either limit changes. Restore
  // the active view's value after Solid has updated both limits and the step.
  createEffect(() => {
    slider.valueAsNumber = p.setting.value();
  });
  function position() {
    const rect = trigger.getBoundingClientRect();
    panel.style.left = rect.left + rect.width / 2 + "px";
  }
  createEffect(() => {
    if (!open()) return;
    position();
    // WebKit can leave focus on the document body after dragging the slider.
    // Keep arrows away from the reader's window listener while the panel is up.
    function keyDown(e: KeyboardEvent) {
      if (!panel.matches(":popover-open")) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        panel.hidePopover();
        trigger.focus({preventScroll:true});
      }
    }
    window.addEventListener("resize", position);
    document.addEventListener("keydown", keyDown);
    onCleanup(() => {
      window.removeEventListener("resize", position);
      document.removeEventListener("keydown", keyDown);
    });
  });
  return <div class="reading-text-size" onFocusOut={e => {
    if (open() && e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) panel.hidePopover();
  }}>
    <button ref={trigger} type="button" class="reading-size-toggle" popovertarget={id}
      aria-label={p.setting.label} aria-describedby={id + "-value"} aria-controls={id}
      aria-haspopup="dialog" aria-expanded={open()} title={p.setting.label}>
      <b>Aa</b><span id={id + "-value"}>{percent()}</span><Icon name="chevron-up" />
    </button>
    <div ref={panel} id={id} class="reading-size-panel" popover="auto" role="dialog"
      aria-labelledby={id + "-label"} on:beforetoggle={event => setOpen((event as ToggleEvent).newState === "open")}>
      <div class="reading-size-heading">
        <label id={id + "-label"} for={id + "-slider"}>{p.setting.label}</label>
        <span>{percent()}</span>
      </div>
      <div class="reading-size-range">
        <span aria-hidden="true" title={p.labels.smaller}>A</span>
        <input ref={slider} autofocus id={id + "-slider"} type="range" min={p.setting.min}
          max={p.setting.max} step={p.setting.step} aria-valuetext={percent()}
          onInput={e => p.setting.change(e.currentTarget.valueAsNumber)} />
        <span aria-hidden="true" title={p.labels.larger}>A</span>
      </div>
      <button type="button" title={p.labels.reset} disabled={p.setting.value() === p.setting.default}
        onClick={() => {
          p.setting.change(p.setting.default);
          slider.focus({preventScroll:true});
        }}>
        <Icon name="arrow-counterclockwise" /> Reset to 100%
      </button>
    </div>
  </div>;
}

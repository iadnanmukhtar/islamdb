import { onCleanup } from "solid-js";
import { Icon } from "../../shared/icon";

export function ShareSize(p: { label: string; value: number; change: (value: number) => void }) {
  const update = (next: number) => p.change(Math.max(0, Math.min(130, next)));
  function step(delta: number) {
    const label = delta > 0 ? "Increase" : "Decrease";
    let timer = 0, repeated = false;
    const stop = () => window.clearTimeout(timer);
    onCleanup(stop);
    function repeat() {
      repeated = true;
      update(p.value + delta);
      if (p.value > 0 && p.value < 130) timer = window.setTimeout(repeat, 110);
    }
    return <button type="button" aria-label={label + " " + p.label + " text size"}
      disabled={delta > 0 ? p.value === 130 : !p.value}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        repeated = false;
        timer = window.setTimeout(repeat, 420);
      }}
      onLostPointerCapture={stop} onPointerUp={stop} onPointerCancel={stop} onBlur={stop}
      onClick={e => { if (!e.detail || !repeated) update(p.value + delta); }}>
      <Icon name={delta > 0 ? "plus" : "dash"} />
    </button>;
  }
  const display = () => p.value ? p.value + "%" : "Off";
  return <div class="share-size">
    {p.label}
    <div>
      {step(-5)}
      <span role="spinbutton" tabIndex={0} aria-label={p.label + " text size"}
        aria-valuemin={0} aria-valuemax={130} aria-valuenow={p.value} aria-valuetext={display()}
        on:keydown={e => {
          const values: Record<string, number> = {
            ArrowUp: p.value + 5, ArrowRight: p.value + 5,
            ArrowDown: p.value - 5, ArrowLeft: p.value - 5, Home: 0, End: 130,
          };
          if (Object.hasOwn(values, e.key)) {
            e.preventDefault();
            update(values[e.key]);
          }
        }}>{display()}</span>
      {step(5)}
    </div>
  </div>;
}

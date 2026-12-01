import { createMemo, createSignal, For, onCleanup, onMount } from "solid-js";
import type { Row } from "../../shared/data";
import { passageFragments } from "../reader/passage-text";

export function MushafMarquee(p: {
  entry: Row;
  reference: string;
  reciter?: string;
  details?: () => void;
  paused: boolean;
  speed: number;
}) {
  const language = () =>
    p.entry.text_en ? "en" : p.entry.text_ur ? "ur" : "ar";
  const translation = createMemo(() => {
    const raw = p.entry.text_en || p.entry.text_ur || p.entry.text || "";
    const body = passageFragments(
      raw.replace(/\[\^[^\]]+\]/g, ""),
      "",
      "mushaf-marquee",
    ).body;
    const doc = new DOMParser().parseFromString(body, "text/html");
    doc
      .querySelectorAll('sup,sub,[role="doc-noteref"],[role="doc-endnote"]')
      .forEach((note) => note.remove());
    return doc.body.textContent?.replace(/\s+/g, " ").trim() || "";
  });
  let bar!: HTMLElement, entry!: HTMLSpanElement;
  const [distance, setDistance] = createSignal(0),
    [copies, setCopies] = createSignal(2);
  onMount(() => {
    const measure = () => {
      const width = entry.getBoundingClientRect().width;
      if (width > 0) {
        setDistance(width);
        setCopies(Math.ceil(bar.clientWidth / width) + 1);
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(entry);
    measure();
    onCleanup(() => observer.disconnect());
  });
  function content() {
    return (
      <>
        <span class="quran-mushaf-marquee-credit">
          {[p.reciter, p.entry.shortName_en || p.entry.alias]
            .filter(Boolean)
            .join(" · ")}{" "}
          ·{" "}
        </span>
        <sup>{p.reference}</sup>{" "}
        <bdi lang={language()} dir={language() === "en" ? "ltr" : "rtl"}>
          {translation()}
        </bdi>
        <span aria-hidden="true">　·　</span>
      </>
    );
  }
  return (
    <aside
      ref={bar}
      class="quran-mushaf-marquee"
      aria-label={"Translation of Quran " + p.reference}
      dir="ltr"
    >
      <div
        class="quran-mushaf-marquee-track"
        style={{
          "--marquee-offset": -distance() + "px",
          "animation-duration":
            Math.max(4, translation().length / 12) / p.speed + "s",
          "animation-direction": language() === "en" ? "normal" : "reverse",
          "animation-play-state": p.paused ? "paused" : "running",
        }}
      >
        <span ref={entry}>{content()}</span>
        <For each={Array.from({ length: copies() }, (_, i) => i)}>
          {() => <span aria-hidden="true">{content()}</span>}
        </For>
      </div>
      {p.details && (
        <button
          class="quran-mushaf-marquee-details"
          aria-label="Word details"
          title="Word details"
          onClick={p.details}
        />
      )}
    </aside>
  );
}

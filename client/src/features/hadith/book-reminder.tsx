import { FeedbackMessage } from "../../shared/feedback-message";
import {
  createResource,
  createSignal,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { json, type Row } from "../../shared/data";
import { Icon } from "../../shared/icon";
import { HadithCard } from "./hadith-card";

export function BookReminder(p: { book: Row }) {
  const [visible, setVisible] = createSignal(false);
  let region!: HTMLElement;
  onMount(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(region);
    onCleanup(() => observer.disconnect());
  });
  const [reading, { refetch }] = createResource(
    () => visible() && p.book.alias,
    async (alias) => {
      try {
        return await json("/library-reminder/" + encodeURIComponent(alias));
      } catch {
        return { error: true };
      }
    },
  );
  return (
    <section ref={region} class="book-contents-reminder">
      <h3>
        {p.book.type === "sirah" ? "Passage" : "Hadith"} Reminder{" "}
        <button
          class="btn btn-link"
          disabled={reading.loading}
          aria-label="Load another reminder"
          onClick={() => refetch()}
        >
          <Icon name="arrow-clockwise" />
        </button>
      </h3>
      <Show when={reading.loading}>
        <p role="status">Loading reminder…</p>
      </Show>
      <Show when={reading()?.error}>
        <FeedbackMessage error message="The reminder could not load." retry={() => refetch()} retryLabel="Try again" />
      </Show>
      <Show
        when={
          reading() &&
          !reading()?.error &&
          !reading()?.item
        }
      >
        <p>No reminder available.</p>
      </Show>
      <Show when={reading()?.item} keyed>
        {(item) => (
          <HadithCard
            reminder
            contentsReminder
            book={{
              alias: item.alias, name: item.name, name_en: item.name_en,
              type: item.type || p.book.type,
              shortName: item.shortName,
              shortName_en: item.shortName_en,
            }}
            item={item}
            context={item.context}
          />
        )}
      </Show>
    </section>
  );
}

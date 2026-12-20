import {
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  type JSX,
} from "solid-js";
import { json, type Row } from "../../shared/data";

// Mount a new sentinel after each batch so short lists can fill the viewport.
function NextBatch(p: { load: () => void }) {
  let marker!: HTMLDivElement;
  onMount(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && marker.isConnected) {
          observer.disconnect();
          p.load();
        }
      },
      {
        root: marker.closest(".dictionary-modal-body"),
        rootMargin: "0px 0px 180px 0px",
      },
    );
    observer.observe(marker);
    onCleanup(() => observer.disconnect());
  });
  return <div ref={marker} aria-hidden="true" />;
}

export function DictionaryPages(p: {
  path: string;
  label: string;
  children: (item: Row) => JSX.Element;
}) {
  const [offset, setOffset] = createSignal(0);
  type Batch = { items: Row[]; nextOffset: number | null; failed?: boolean };
  const [page, { refetch }] = createResource(
    () => ({ start: offset(), path: p.path }),
    async ({ start, path }, { value }: { value?: Batch }): Promise<Batch> => {
      const items = start ? value?.items || [] : [];
      try {
        const data = await json(path + "&offset=" + start);
        return {
          items: [...items, ...data.items],
          nextOffset: data.nextOffset > start ? data.nextOffset : null,
        };
      } catch {
        return { items, nextOffset: start, failed: true };
      }
    },
  );
  return (
    <>
      <For each={page.latest?.items}>{p.children}</For>
      <Show
        when={!page.loading}
        fallback={
          <span class="dictionary-loading" role="status">
            Loading {p.label}…
          </span>
        }
      >
        <Show
          when={!page()?.failed}
          fallback={
            <button class="btn btn-link" onClick={() => refetch()}>
              Retry loading {p.label}
            </button>
          }
        >
          <Show when={page()?.nextOffset} keyed>
            {(next) => <NextBatch load={() => setOffset(next)} />}
          </Show>
        </Show>
      </Show>
    </>
  );
}

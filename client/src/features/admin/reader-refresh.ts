import { contentEditTags } from "../../../../shared/reader-body-tags";
import { revalidate } from "@solidjs/router";
import {
  createMemo,
  createResource,
  createSignal,
  onCleanup,
  untrack,
  type ResourceSource,
  type Signal,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { isServer } from "solid-js/web";
import { auth, invalidateBrowserPages, load, readerQueryKey, refreshBrowserReads, type Row } from "../../shared/data";

const mounted = new Set<() => Promise<void>>();
const enabled = () => !isServer && !!auth();

export function onReaderRefresh(refresh: () => Promise<void>) {
  // Study can mount before the reader signs in and enables admin actions.
  if (isServer) return;
  mounted.add(refresh);
  onCleanup(() => mounted.delete(refresh));
}

// Keep the same record objects during an edit refresh. A normal navigation still
// gets a fresh resource, including when the first response came from SSR.
export function readerResource<K, T>(
  source: ResourceSource<K>,
  fetcher: (key: K) => Promise<T>,
  options?: { initialValue: T },
) {
  const key = createMemo(() =>
    typeof source === "function" ? (source as () => K)() : source,
  );
  if (!enabled()) return createResource(key, fetcher, options);
  let update: ((value: T) => void) | undefined;
  let installedKey: K | false | null | undefined;
  const result = createResource(key, fetcher, {
    ...options,
    storage(initial): Signal<T | undefined> {
      const [value, setValue] = createSignal<T>();
      function install(next: T | undefined) {
        if (next && typeof next === "object") {
          if (update && installedKey === key()) {
            update(next);
            return next;
          }
          installedKey = key();
          const [store, setStore] = createStore<{ data: T }>({ data: next });
          update = (fresh) =>
            setStore("data", reconcile(fresh, { merge: true }));
          setValue(() => store.data);
        } else {
          update = undefined;
          setValue(() => next);
        }
        return next;
      }
      install(initial);
      return [
        value,
        // A resource writes its SSR value inside the computation that loads it.
        // Reading the previous value here must not subscribe that loader to its own writes.
        (input) => untrack(() => install(
          typeof input === "function"
            ? (input as (v: T | undefined) => T)(value())
            : (input as T | undefined),
        )),
      ] as Signal<T | undefined>;
    },
  });
  let generation = 0;
  const refresh = async () => {
    const current = key(),
      apply = update,
      ticket = ++generation;
    if (!apply || current == null || current === false) return;
    const fresh = await fetcher(current as K);
    if (ticket !== generation || apply !== update || current !== key()) return;
    if (
      fresh &&
      typeof fresh === "object" &&
      (("unavailable" in fresh && fresh.unavailable) ||
        ("failed" in fresh && fresh.failed) ||
        ("status" in fresh && Number(fresh.status) >= 400))
    )
      throw Object.assign(Error("Reader refresh failed"), {
        status: "status" in fresh ? Number(fresh.status) : 503,
      });
    apply(fresh);
  };
  onReaderRefresh(refresh);
  onCleanup(() => { generation++; });
  return result;
}

// Infinite readers append segments outside their initial route resource.
export function segmentLoader<T extends Row = Row>(
  fetchPage: (path: string) => Promise<T> = load as (
    path: string,
  ) => Promise<T>,
) {
  const segments = new Map<string, (next: T) => void>();
  let disposed = false,
    generation = 0;
  const refresh = async () => {
    const ticket = ++generation;
    await Promise.all(
      [...segments].map(async ([path, apply]) => {
        const fresh = await fetchPage(path);
        if (!disposed && generation === ticket && segments.get(path) === apply)
          apply(fresh);
      }),
    );
  };
  onReaderRefresh(refresh);
  onCleanup(() => {
    disposed = true;
    segments.clear();
  });
  return async (path: string) => {
    const data = await fetchPage(path);
    if (!enabled() || disposed) return data;
    const [store, setStore] = createStore(data);
    segments.set(path, (fresh) => setStore(reconcile(fresh, { merge: true })));
    return store;
  };
}
export async function refreshReader(
  result: { cacheTags?: string[]; stableNavigation?: boolean },
  anchorSelector?: string,
) {
  const tags = result.cacheTags;
  const anchor = anchorSelector && document.querySelector(anchorSelector);
  const top = anchor ? anchor.getBoundingClientRect().top : undefined;
  let interrupted = false;
  const interrupt = () => { interrupted = true; };
  const inputs = ["wheel", "touchstart", "keydown", "pointerdown"];
  if (anchor) for (const event of inputs) window.addEventListener(event, interrupt, { passive: true });
  try {
    await invalidateBrowserPages(tags && contentEditTags(tags, result)).catch(() => {});
    await refreshBrowserReads(async () => {
      await revalidate(readerQueryKey);
      await Promise.all([...mounted].map((refresh) => refresh()));
    });
    if (anchorSelector && top !== undefined) {
      const updated = document.querySelector(anchorSelector);
      if (updated && !interrupted) window.scrollBy({ top: updated.getBoundingClientRect().top - top, behavior: "instant" });
    }
  } finally {
    if (anchor) for (const event of inputs) window.removeEventListener(event, interrupt);
  }
}

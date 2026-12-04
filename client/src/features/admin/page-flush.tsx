import { useLocation } from "@solidjs/router";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { isServer } from "solid-js/web";
import { readerBodyTags, flushContentTags } from "../../../../shared/reader-body-tags";
import { db, fetchApi, flushBrowserReads, json } from "../../shared/data";

type Manifest = {tags: string[]; paths: string[]};

async function flushPage(manifest: Manifest) {
  const tags = new Set(manifest.tags);
  const paths = new Set(manifest.paths);
  // Some resources are loaded by the browser only. Include their actual cache
  // keys even when hydration initially reused an IndexedDB response.
  for (const path of flushBrowserReads) {
    if (paths.has(path)) continue;
    paths.add(path);
    const response = await fetchApi(path, "GET", undefined, {
      cache:"no-store", headers:{"x-reader-cache-trace":"1"},
    });
    if (!response.ok) throw Error("Could not read the page content to flush.");
    if (!response.headers.get("cache-control")?.includes("public")) continue;
    for (const tag of flushContentTags(path, await response.json())) tags.add(tag);
    for (const key of (response.headers.get("x-reader-cache-keys") || "").split(",").filter(Boolean))
      tags.add("key:" + key);
  }
  await json("/admin/content/flush", "POST", {tags:[...tags]});
  await db.pages.filter(row => paths.has(row.key) ||
    readerBodyTags(row.data).some(tag => tags.has(tag))).delete();
}

export function PageFlush() {
  const route = useLocation();
  const [message, setMessage] = createSignal("");
  createEffect(() => {
    const path = route.pathname + route.search;
    if (isServer || !new URLSearchParams(route.search).has("flush")) return;
    let active = true;
    onCleanup(() => { active = false; flushBrowserReads.clear(); setMessage(""); });
    const run = async () => {
      const navigation = performance.getEntriesByType("navigation")[0];
      if (navigation && new URL(navigation.name).pathname + new URL(navigation.name).search !== path) {
        // A client-side navigation needs a document render to discover SSR reads.
        window.location.replace(window.location.href);
        return;
      }
      const node = document.getElementById("reader-flush-data");
      if (!node) throw Error("The page could not provide its cache entries. Reload to try again.");
      setMessage("Refreshing this page’s cached content…");
      await flushPage(JSON.parse(node.textContent || "") as Manifest);
      if (!active) return;
      const url = new URL(window.location.href);
      url.searchParams.delete("flush");
      window.location.replace(url.href);
    };
    // Hydration can begin before the closing body and its manifest have arrived.
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
    else queueMicrotask(start);
    function start() {
      if (active) void run().catch(error => { if (active) setMessage(error.message || "Page refresh failed."); });
    }
  });
  return <Show when={message()}><div role="status">{message()}</div></Show>;
}

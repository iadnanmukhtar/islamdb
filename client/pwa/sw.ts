import policy from "../../shared/cache-policy/reader-cache-settings.json" with { type: "json" };
declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Parameters<typeof precache>[0] };
import {
  precache,
  getCacheKeyForURL,
  matchPrecache,
  cleanupOutdatedCaches,
} from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { clientsClaim } from "workbox-core";
clientsClaim();
cleanupOutdatedCaches();
precache(self.__WB_MANIFEST);
// Use normal HTTP freshness online and the installed offline shell on network failure.
registerRoute(
  ({ request, url }) => url.origin === self.location.origin && (
    request.mode === "navigate" ? !/^\/(?:quran\/)?api\//.test(url.pathname) : !!getCacheKeyForURL(url.href)
  ),
  async ({ request }) => {
    try {
      return await fetch(request);
    } catch {
      const fallback = request.mode === "navigate" ? policy.browser.shell.offlinePage : request.url;
      return (await matchPrecache(fallback)) || Response.error();
    }
  },
);

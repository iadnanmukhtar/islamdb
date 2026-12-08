import { readerCachePolicy } from "../shared/reader-cache-policy";
import { readerBuildId } from "./reader-build";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  publicDir: false,
  build: {
    outDir: ".output/public",
    emptyOutDir: false,
    rollupOptions: {
      input: "pwa/entry.ts",
      output: { entryFileNames: "pwa-manifest.js" },
    },
  },
  plugins: [
    VitePWA({
      strategies: "injectManifest",
      srcDir: "pwa",
      filename: "sw.ts",
      manifest: false,
      injectRegister: false,
      injectManifest: {
        globPatterns: readerCachePolicy.browser.shell.assetGlobs,
        manifestTransforms: [
          async entries => ({
            manifest: entries.map(entry => {
              if (entry.revision && /^static\/(?:css\/[^/]+|vendor\/bootstrap\.min)\.css$/.test(entry.url))
                return { ...entry, url: entry.url + "?v=" + entry.revision, revision: null };
              return entry;
            }),
          }),
        ],
        additionalManifestEntries: [
          { url: readerCachePolicy.browser.shell.offlinePage, revision: readerBuildId(process.cwd()) },
        ],
      },
    }),
  ],
});

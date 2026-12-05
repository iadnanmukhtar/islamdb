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
        globPatterns: [
          "_build/**/*.{js,css,woff2}",
          "icon*.png",
          "static/css/*.css",
          "static/vendor/bootstrap.min.css",
          "static/fonts/**/*.woff2",
          "static/img/*.svg",
          "static/img/bookbinding-grain.webp",
          "static/img/quran/mudhakkir.svg",
          "*.webmanifest",
          "static/img/pwa/quran-*.png",
          "static/img/*apple-touch-icon.png",
        ],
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
          { url: "/offline", revision: readerBuildId(process.cwd()) },
        ],
      },
    }),
  ],
});

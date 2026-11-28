import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  publicDir: false,
  build: {
    outDir: ".output/public",
    emptyOutDir: false,
    rollupOptions: {
      input: "pwa/entry.js",
      output: { entryFileNames: "pwa-manifest.js" },
    },
  },
  plugins: [
    VitePWA({
      strategies: "injectManifest",
      srcDir: "pwa",
      filename: "sw.js",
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
          "manifest.webmanifest",
        ],
        additionalManifestEntries: [
          { url: "/offline", revision: String(Date.now()) },
        ],
      },
    }),
  ],
});

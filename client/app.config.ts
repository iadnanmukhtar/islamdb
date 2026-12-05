import { defineConfig } from "@solidjs/start/config";
import { build, type Rollup } from "vite";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const resolvePackage = createRequire(import.meta.url);
const vendor = new URL("./public/static/vendor/", import.meta.url);
mkdirSync(vendor, { recursive: true });
copyFileSync(resolvePackage.resolve("bootstrap/dist/css/bootstrap.min.css"), new URL("bootstrap.min.css", vendor));

// Match Workbox's content revisions so the HTML and offline cache request the same CSS.
const stylesheets = [
  "/static/vendor/bootstrap.min.css",
  ...["kitab", "hafs", "ux-foundations", "ivory", "home-library", "book-carousel", "book-toc"]
    .map(name => "/static/css/" + name + ".css"),
].map(path => {
  const bytes = readFileSync(new URL("./public" + path, import.meta.url));
  return path + "?v=" + createHash("md5").update(bytes).digest("hex");
});

const app = defineConfig({
  server: {
    preset: "node-server",
    rollupConfig: {
      output: {
        banner: (chunk: Rollup.RenderedChunk) => chunk.isEntry && chunk.fileName === "index.mjs"
          ? 'import "../../../scripts/newrelic.cjs";' : "",
      },
    },
  },
  vite: { define: { __CORPUS_HTML_BUILD__: JSON.stringify(randomUUID()), __READER_STYLESHEETS__: JSON.stringify(stylesheets) }, server: { fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/settings.json", ...(process.env.ISLAMDB_SETTINGS ? [process.env.ISLAMDB_SETTINGS] : [])] } } },
  middleware: "./src/middleware.ts",
  serialization: { mode: "json" },
});
app.hooks.hook("app:build:nitro:assets:copy:end", async () => {
  await build({ configFile: "pwa.config.ts" });
});
export default app;

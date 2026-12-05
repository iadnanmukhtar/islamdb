import type { Nitro } from "nitropack";
import { defineConfig } from "@solidjs/start/config";
import { build, type Rollup } from "vite";
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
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
  vite: { define: { __READER_STYLESHEETS__: JSON.stringify(stylesheets) }, server: { fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/settings.json", ...(process.env.ISLAMDB_SETTINGS ? [process.env.ISLAMDB_SETTINGS] : [])] } } },
  middleware: "./src/middleware.ts",
  serialization: { mode: "json" },
});
// The browser manifest names the assets referenced by cached HTML. Include the
// compiled SSR modules as server-only changes can alter the rendered document.
app.hooks.hook("app:build:nitro:config", ({ nitro }: { nitro: Nitro }) => {
  const root = nitro.options.rootDir;
  const ssr = join(root, ".vinxi/build/ssr");
  const digest = createHash("sha256").update(readFileSync(join(root, "package-lock.json")))
    .update(readFileSync(join(root, ".vinxi/build/client/_build/.vite/manifest.json")));
  for (const file of readdirSync(ssr, { recursive: true, encoding: "utf8" }).sort()) {
    if (!/\.(js|css|json)$/.test(file)) continue;
    // Vinxi embeds the absolute checkout path in its server route metadata.
    const code = readFileSync(join(ssr, file), "utf8").replaceAll(root + "/", "");
    digest.update(file).update("\0").update(code).update("\0");
  }
  nitro.options.replace = { ...nitro.options.replace, __CORPUS_HTML_BUILD__: JSON.stringify(digest.digest("hex")) };
});
app.hooks.hook("app:build:nitro:assets:copy:end", async () => {
  await build({ configFile: "pwa.config.ts" });
});
export default app;

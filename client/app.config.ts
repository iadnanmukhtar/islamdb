import { readerPolicyRevision } from "../shared/reader-policy-revision";
import { readerCachePolicy } from "../shared/reader-cache-policy";
import type { Nitro } from "nitropack";
import { defineConfig } from "@solidjs/start/config";
import { build, type Plugin, type Rollup } from "vite";
import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { compressReaderAssets } from "./reader-compression";
import { readerBuildId } from "./reader-build";
import { fileURLToPath } from "node:url";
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

const stableAssetHeaders = {"Cache-Control": "public, max-age=0, s-maxage=300, must-revalidate"};
const production = process.env.NODE_ENV === "production";
const app = defineConfig({
  // Published JS already runs in the browser. Keep Solid transforms for JSX and TSX.
  solid: production ? { exclude: /\/node_modules\/.*\.js$/ } : {},
  server: {
    preset: "node-server",
    compressPublicAssets: { gzip: true, brotli: false },
    routeRules: readerCachePolicy.assignments.assets.policy === "cdn" ? {
      "/_build/assets/**": {headers: {"Cache-Control": "public, max-age=31536000, immutable"}},
      "/quran/_build/assets/**": {headers: {"Cache-Control": "public, max-age=31536000, immutable"}},
      "/static/**": {headers: stableAssetHeaders},
      ...Object.fromEntries(["/icon192.png", "/icon512.png", "/favicon.ico", "/manifest.webmanifest", "/quran.webmanifest"]
        .map(path => [path, {headers: stableAssetHeaders}])),
    } : {},
    // Compatibility for previously served documents and installed workers.
    publicAssets: [{
      dir: fileURLToPath(new URL("./.vinxi/build/client/_build/assets/", import.meta.url)),
      baseURL: "/quran/_build/assets",
      maxAge: 31536000,
    }],
    rollupConfig: {
      output: {
        banner: (chunk: Rollup.RenderedChunk) => chunk.isEntry && chunk.fileName === "index.mjs"
          ? 'import "../../../scripts/newrelic.cjs";' : "",
      },
    },
  },
  vite: ({ router }: { router: string }) => ({
    build: { reportCompressedSize: false },
    // Keep Mermaid lazy and use its prebuilt ESM chunks only in the browser.
    // Server builds leave the package external.
    resolve: production && router === "client" ? {
      alias: { mermaid: resolvePackage.resolve("mermaid/dist/mermaid.esm.min.mjs") },
    } : {},
    // Resolve lazy JS, CSS and font dependencies from the importing asset's namespace.
    experimental: { renderBuiltUrl: (_file: string, { type }: { type: "asset" | "public" }) => type === "asset" ? { relative: true } : undefined },
    define: { __READER_POLICY_REVISION__: JSON.stringify(readerPolicyRevision), __READER_STYLESHEETS__: JSON.stringify(stylesheets) },
    server: { fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/settings.json", ...(process.env.ISLAMDB_SETTINGS ? [process.env.ISLAMDB_SETTINGS] : [])] } },
    plugins: [{
      name: "vinxi-public-asset-warnings",
      apply: "build",
      configResolved({ logger }) {
        // Vinxi packages public assets after Vite builds each router.
        const warnOnce = logger.warnOnce.bind(logger);
        logger.warnOnce = (message, options) => {
          const match = /^\s*(\/static\/[\w./-]+)(?:[?#]\S*)? referenced in \S+ didn't resolve at build time, it will remain unchanged to be resolved at runtime$/.exec(message);
          if (match && !match[1].split("/").includes("..")) {
            const file = new URL("./public" + match[1], import.meta.url);
            if (statSync(file, { throwIfNoEntry: false })?.isFile()) return;
          }
          warnOnce(message, options);
        };
      },
    } satisfies Plugin],
  }),
  middleware: "./src/middleware.ts",
  serialization: { mode: "json" },
});
// The client build writes this manifest before Vinxi starts the server-function
// worker. Keep its handler, but avoid compiling every page again for an empty manifest.
app.hooks.hook("app:build:router:start", ({ router }: { router: { name: string; internals: { routes?: unknown } } }) => {
  if (router.name !== "server-fns") return;
  const manifest = new URL("./node_modules/.tanstack-start/server-functions-manifest.json", import.meta.url);
  if (statSync(manifest, { throwIfNoEntry: false }) && readFileSync(manifest, "utf8").trim() === "{}") {
    delete router.internals.routes;
  }
});
// The browser manifest names the assets referenced by cached HTML. Include the
// compiled SSR modules as server-only changes can alter the rendered document.
app.hooks.hook("app:build:nitro:config", ({ nitro }: { nitro: Nitro }) => {
  const root = nitro.options.rootDir;
  nitro.options.replace = { ...nitro.options.replace, __CORPUS_HTML_BUILD__: JSON.stringify(readerBuildId(root)) };
});
app.hooks.hook("app:build:nitro:assets:copy:end", async ({ nitro }: { nitro: Nitro }) => {
  await compressReaderAssets(nitro.options.output.publicDir);
  await build({ configFile: "pwa.config.ts" });
});
export default app;

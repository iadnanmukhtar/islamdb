import { defineConfig } from "@solidjs/start/config";
import { build } from "vite";
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const resolvePackage = createRequire(import.meta.url);
const vendor = new URL("./public/static/vendor/", import.meta.url);
mkdirSync(vendor, { recursive: true });
copyFileSync(resolvePackage.resolve("bootstrap/dist/css/bootstrap.min.css"), new URL("bootstrap.min.css", vendor));

const app = defineConfig({
  server: { preset: "node-server" },
  vite: { server: { fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/settings.json", ...(process.env.ISLAMDB_SETTINGS ? [process.env.ISLAMDB_SETTINGS] : [])] } } },
  middleware: "./src/middleware.ts",
  serialization: { mode: "json" },
});
app.hooks.hook("app:build:nitro:assets:copy:end", async () => {
  await build({ configFile: "pwa.config.mjs" });
});
export default app;

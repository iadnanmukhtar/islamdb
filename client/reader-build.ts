import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function readerBuildId(root: string) {
  const ssr = join(root, ".vinxi/build/ssr");
  const digest = createHash("sha256").update(readFileSync(join(root, "package-lock.json")))
    .update(readFileSync(join(root, ".vinxi/build/client/_build/.vite/manifest.json")));
  for (const file of readdirSync(ssr, { recursive: true, encoding: "utf8" }).sort()) {
    if (!/\.(js|css|json)$/.test(file)) continue;
    // Vinxi embeds the absolute checkout path in its server route metadata.
    const code = readFileSync(join(ssr, file), "utf8").replaceAll(root + "/", "");
    digest.update(file).update("\0").update(code).update("\0");
  }
  return digest.digest("hex");
}

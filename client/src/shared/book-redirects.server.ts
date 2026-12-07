import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { bookRedirectFile, resolveBookRedirect, type BookRedirects } from "../../../shared/book-redirects.js";
import { apiOrigin } from "./api-origin.js";

const file = join(process.env.ISLAMDB_STATE_DIR || join(homedir(), ".islamdb"), bookRedirectFile);
let cached: { signature: string; catalog: Promise<BookRedirects> } | undefined;

export async function readerBookRedirect(path: string, headers: Record<string, string>) {
  try {
    // Catalog publication uses atomic rename. The inode changes even for a same-size edit.
    const stats = await stat(file, { bigint: true });
    const signature = stats.ino + "/" + stats.mtimeNs;
    if (cached?.signature !== signature)
      cached = { signature, catalog: readFile(file, "utf8").then(JSON.parse) };
    return resolveBookRedirect(path, await cached.catalog);
  } catch {
    cached = undefined;
    // Covers a rolling deployment or a reader without the shared state mount.
    const response = await fetch(apiOrigin() + "/api/v1/reader/book-redirect?path=" + encodeURIComponent(path), { headers }).catch(() => null);
    return response?.ok ? (await response.json()).path : "";
  }
}

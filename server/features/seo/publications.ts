import { blogUrl } from "../community/articles.js";
import communityPostIdentity from "../community/services/CommunityPostIdentity.js";
import communityName from "../community/services/CommunityName.js";
import { logFailure } from "../../logFailure.js";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HttpError, rows, settings } from "../../db.js";
import { publicPosts, published } from "../search/sources.js";

function escapeXml(value: string) {
  return value.replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const publication = settings.publication;

export async function publicationFeed(requestOrigin?: unknown) {
  const url = URL.parse(String(publication.publicOrigin || requestOrigin));
  if (!url || !["http:", "https:"].includes(url.protocol)) throw new HttpError(400, "Invalid feed origin");
  const topic = url.origin + "/feed.atom";
  const hub = publication.websubHub;
  const items = await rows(`SELECT p.id,p.guid,l.slug,a.handle,a.name,a.custom_name,
    p.public_title,p.public_subtitle,p.published_at,COALESCE(p.public_updated_at,p.published_at) updated
    FROM ${publicPosts} WHERE ${published} AND p.published_at IS NOT NULL
    ORDER BY updated DESC,p.id DESC LIMIT 100`);
  const updated = (date: Date) => date.toISOString();
  const entries = items.map(row => {
    const path = row.slug ? blogUrl(row.slug) : communityPostIdentity.url(row);
    const href = escapeXml(new URL(path, url.origin).href);
    const author = communityName(row.name,row.custom_name) || row.handle;
    return `<entry><id>${href}</id><link rel="alternate" href="${href}"/>
<title>${escapeXml(row.public_title || "Article")}</title><author><name>${escapeXml(author)}</name></author>
<published>${updated(row.published_at)}</published><updated>${updated(row.updated)}</updated>
<summary>${escapeXml(row.public_subtitle || row.public_title || "Article")}</summary></entry>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><id>${escapeXml(topic)}</id><title>IslamDB recent publications</title>
<author><name>IslamDB</name></author><updated>${updated(items[0]?.updated || new Date(0))}</updated>
<link rel="self" type="application/atom+xml" href="${escapeXml(topic)}"/>
${hub ? '<link rel="hub" href="' + escapeXml(hub) + '"/>' : ""}
${entries.join("\n")}
</feed>\n`;
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

// A single feed notification covers all committed changes since the last acknowledgement.
export function publicationWorker(topic: string, hub: string, directory: string, load: () => Promise<string>) {
  const checkpoint = join(directory, "websub-" + digest(hub + "\n" + topic));
  let timer: NodeJS.Timeout | undefined;
  let running = false, dirty = false, stopped = false, failures = 0;
  function schedule(delay: number) {
    if (stopped || timer || running) return;
    timer = setTimeout(run, delay);
    timer.unref();
  }
  async function run() {
    timer = undefined;
    dirty = false;
    running = true;
    try {
      const fingerprint = digest(await load());
      const previous = await readFile(checkpoint, "utf8").catch(error => {
        if (error.code !== "ENOENT") throw error;
        return "";
      });
      if (previous !== fingerprint) {
        await mkdir(directory, { recursive: true });
        const response = await fetch(hub, {
          method: "POST", body: new URLSearchParams({"hub.mode":"publish", "hub.url":topic}),
          redirect: "error", signal: AbortSignal.timeout(10000),
        });
        await response.body?.cancel();
        if (!response.ok) throw new Error("Hub returned HTTP " + response.status);
        const temp = checkpoint + "." + process.pid;
        await writeFile(temp, fingerprint);
        await rename(temp, checkpoint);
      }
      failures = 0;
    } catch (error) {
      failures++;
      logFailure("Publication notification will retry", error, { consecutiveFailures: failures });
    } finally {
      running = false;
      if (failures) schedule(Math.min(300000, 1000 * 2 ** Math.min(failures, 9)));
      else if (dirty) schedule(0);
    }
  }
  function changed() { dirty = true; schedule(0); }
  // Reconcile on startup and pick up publications written by sibling processes.
  const interval = setInterval(changed, 300000);
  interval.unref();
  changed();
  return { changed, stop() { stopped = true; clearTimeout(timer); clearInterval(interval); } };
}

let worker: ReturnType<typeof publicationWorker> | undefined;
export function startPublicationNotifications() {
  const origin = publication.publicOrigin, hub = publication.websubHub;
  if (origin && hub) worker = publicationWorker(new URL("/feed.atom", origin).href, hub,
    publication.stateDir, publicationFeed);
}
export function publicationsChanged() { worker?.changed(); }
export function stopPublicationNotifications() { worker?.stop(); }

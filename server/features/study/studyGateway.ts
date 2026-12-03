import { accountSessions } from "./accountSessions.js";
import { refreshBookCatalog } from "../library/books.js";
import { contentEditing } from "../reader/contentEditing.js";
import { memorizationRoutes } from "./memorizationRoutes.js";
import { blogArchive } from "../community/blogArchive.js";
import { emailUnsubscribe } from "../community/emailUnsubscribe.js";
import express, { type RequestHandler } from "express";
import { pageOf, pool, rows, settings } from "../../db.js";
import { shared } from "../../shared.js";
import { publicationsChanged } from "../seo/publications.js";
import { syncPost, syncAuthor } from "../community/communityIndex.js";

import {studyTools} from "./studyTools.js";

const globals = globalThis as typeof globalThis & Record<string, unknown>;
let initialized: Promise<void> | undefined;
export function initialize() {
  return (initialized ||= (async () => {
    // Only this process sees these bindings. The sibling server owns a separate pool.
    globals.settings = settings;
    globals.dbPool = pool.pool;
    globals.query = async (sql: string) => (await pool.query(sql))[0];
    globals.utils = shared("./lib/Utils");
    globals.arabic = shared("./lib/Arabic");
    await refreshBookCatalog();
    await shared("./lib/Surahs").load();
    // Legacy domain services call these two hooks after a committed publication.
    // Install the IslamDB backend before mounting any writer.
    Object.assign(shared("./lib/CommunitySearchIndex"), {
      syncPost(id: string | number) { publicationsChanged(); return syncPost(id); },
      syncAuthor(uid: string) { publicationsChanged(); return syncAuthor(uid); },
    });
  })().catch((err) => {
    initialized = undefined;
    throw err;
  }));
}
export const initializeDomain: RequestHandler = async (_req, _res, next) => {
  await initialize();
  next();
};

export const study = express.Router();
study.use(initializeDomain);
study.use(
  express.json({ limit: "5mb" }),
  express.urlencoded({ extended: false, limit: "1mb" }),
  shared("cookie-parser")(),
);
study.use("/login", accountSessions);
const adminAccess = shared("./lib/AdminAccess");
study.get("/account/admin-link", adminAccess.privateResponse, adminAccess.authorize, (_req, res) => {
  res.json({ href: "/admin" });
});
study.use("/admin/content", contentEditing);
study.use(studyTools, emailUnsubscribe);
study.get("/blog/archive", async (req, res) => {
  const user = await shared("./lib/GoogleAuth").verifyRequest(req);
  res.set("Cache-Control", "private, no-store");
  res.json(await blogArchive(pageOf({ offset: req.query.offset }).offset, user));
});
study.post("/bookmarks/metadata", async (req, res, next) => {
  // Bookmark previews need the source record, without the grading aggregates in v_hadiths.
  if (Array.isArray(req.body?.hadithIds) && !req.body.headingIds?.length && !req.body.tafsirRefs?.length) {
    const ids = [...new Set<number>(req.body.hadithIds.map(Number).filter((id: number) => Number.isSafeInteger(id) && id > 0))].slice(0, 100);
    const reports = ids.length ? await rows(`SELECT h.id,h.num,h.title_en,h.title,h.body,h.body_en,b.alias,b.type
      FROM hadiths h JOIN books b ON b.id=h.bookId
      WHERE b.hidden=0 AND h.id IN (${ids.map(() => "?").join(",")})`, ids) : [];
    const hadiths = Object.fromEntries(reports.map(row => {
      const ref = row.alias + ":" + row.num;
      const quran = row.alias === "quran";
      return [row.id, {
        ref, url: "/" + ref, type: quran ? "quran" : row.type,
        title: row.title_en || ref, titleAr: row.title || "",
        ...(quran && { body: row.body_en, bodyAr: row.body }),
      }];
    }));
    res.json({ hadiths, headings: {}, tafsirs: {} });
    return;
  }
  req.url = "/metadata";
  return shared("./routes/bookmarks")(req, res, next);
});
study.get("/notebook/shared/:token", async (req, res) => {
  res.set({
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  });
  res.json(await shared("./lib/NotebookShare").read(req.params.token));
});
study.use("/community", (req, res, next) => {
  if ((req.method === "GET" || req.method === "HEAD") && /^\/(?:media\/[^/]+|profile-photo\/[^/]+\/[^/]+)$/.test(req.path)) {
    return shared("./routes/community").pages(req, res, next);
  }
  next();
});
study.use("/memorization", memorizationRoutes);
const owners: Record<string, string> = {
  payments: "payments",
  notebook: "notebook",
  community: "community",
  login: "login",
  "user-settings": "userSettings",
  comments: "comments",
  "blog-comments": "blogComments",
  likes: "likes",
  "content-items": "content_items",
  "content-translations": "contentTranslations",
};
for (const [path, file] of Object.entries(owners)) {
  const router = shared("./routes/" + file);
  study.use(
    "/" + path,
    (path === "community" ? router.api : router) as RequestHandler,
  );
}
export async function communityReading(id: string, user: unknown) {
  const domain = shared("./lib/Community");
  const post = await domain.post(id, user);
  if (post.kind === "article") {
    post.html = shared("./lib/Utils").articleBodyHtml(post.html);
    Object.assign(post, await shared("./lib/HomeArticles").forArticle(post.id));
  }
  return { ...post, social: shared("./lib/CommunitySocialMetadata")("post", { post }), moderationEnabled: domain.moderationEnabled() };
}

export async function communityPage(parts: string[], req: express.Request) {
  await initialize();
  const domain = shared("./lib/Community"),
    auth = shared("./lib/GoogleAuth");
  const user = await auth.verifyRequest(req).catch(() => null);
  if (parts.length === 2 && parts[1] === "moderation") {
    if(!domain.moderationEnabled())return {redirect:"/community/mine"};
    if(!user)return {signedOut:true};
    return domain.moderation(user);
  }
  if (parts.length === 3 && (parts[1] === "p" || parts[1]?.startsWith("@"))) {
    const post = await communityReading(parts[2], user);
    return post.url && post.url !== "/"+parts.join("/") ? { redirect: post.url } : post;
  }
  if (parts[1]?.startsWith("@")) {
    if (parts.length === 2) return domain.profile(parts[1].slice(1), user);
  }
  if (parts.length === 1 || ["following", "mine"].includes(parts[1]))
    return domain.feed({ ...req.query, kind:req.query.filter || req.query.kind, scope: parts[1] || "everyone" }, user);
  throw Object.assign(new Error("Unknown Community page"), { status: 404 });
}

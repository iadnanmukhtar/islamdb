import { comparisonScan } from "../quran/comparison.js";
import { riwayat } from "../../../shared/riwayat.js";
import { mushaf } from "../quran/passages.js";
import { cachedReader, sendCachedReader } from "../../http/readerCache.js";
import blogFeed from "../community/services/BlogFeed.js";
import utilsModule from "../reader/services/Utils.js";
import surahs from "../quran/services/Surahs.js";
import cookieParser from "cookie-parser";
import adminaccessModule from "../account/services/AdminAccess.js";
import googleAuth from "../account/services/GoogleAuth.js";
import bookmarksRoutes from "../account/api/bookmarksRoutes.js";
import notebookShare from "../notebook/services/NotebookShare.js";
import communityRoutes from "../community/api/communityRoutes.js";
import paymentsRoutes from "../account/api/paymentsRoutes.js";
import notebookRoutes from "../notebook/api/notebookRoutes.js";
import loginRoutes from "../account/api/loginRoutes.js";
import userSettingsRoutes from "../account/api/userSettingsRoutes.js";
import commentsRoutes from "../community/api/commentsRoutes.js";
import blogCommentsRoutes from "../community/api/blogCommentsRoutes.js";
import likesRoutes from "../community/api/likesRoutes.js";
import contentItemsRoutes from "../notebook/api/contentItemsRoutes.js";
import contentTranslationsRoutes from "../reader/api/contentTranslationsRoutes.js";
import community from "../community/services/Community.js";
import homeArticles from "../community/services/HomeArticles.js";
import { postMetadata } from "../community/postMetadata.js";
import runtime from "../../runtime.js";
import { accountSessions } from "./accountSessions.js";
import { refreshBookCatalog } from "../library/books.js";
import { contentEditing } from "../reader/contentEditing.js";
import { memorizationRoutes } from "./memorizationRoutes.js";
import { requireFeedFilterSignIn } from "../community/services/CommunityFeedFilters.js";
import { blogArchive } from "../community/blogArchive.js";
import { emailUnsubscribe } from "../community/emailUnsubscribe.js";
import express, { type RequestHandler } from "express";
import { HttpError, pageOf, pool, settings } from "../../db.js";

import {studyTools} from "./studyTools.js";

let initialized: Promise<void> | undefined;
export function initialize() {
  return (initialized ||= (async () => {
    // Initialize the catalog once before serving feature requests.
    runtime.connect(pool);
    await refreshBookCatalog();
    await surahs.load();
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
  cookieParser(),
);
study.use("/login", accountSessions);
const adminAccess = adminaccessModule;
study.get("/account/admin-link", adminAccess.privateResponse, adminAccess.authorize, (_req, res) => {
  res.json({ href: "/admin" });
});
study.use("/admin/mushaf-comparison", adminAccess.privateResponse, adminAccess.authorize,
  (req,res,next) => {
    if (req.cookies?.editMode !== "1" || settings.upstreams.mushafComparison !== true)
      return res.sendStatus(404);
    next();
  });
study.get("/admin/mushaf-comparison", (_req,res) => res.json({enabled:true}));
study.get("/admin/mushaf-comparison/:slug/:page", async (req,res) => {
  const reading = riwayat.find(r=>r[1]===req.params.slug);
  if (!reading || !/^[1-9]\d{0,2}$/.test(req.params.page) || +req.params.page>604) return res.sendStatus(404);
  const {words} = await mushaf(req.params.page);
  const anchor = words[Math.floor(words.length/2)];
  if (!anchor) return res.sendStatus(404);
  try {
    res.json(await comparisonScan(reading,+req.params.page,+anchor.surah,+anchor.ayah));
  } catch {
    res.status(502).json({error:"Matching scan unavailable"});
  }
});
study.use("/admin/content", contentEditing);
study.use(studyTools, emailUnsubscribe);
study.get("/blog/archive/cards", async (req, res) => {
  const { offset } = pageOf({ offset: req.query.offset });
  await sendCachedReader(res, ["blog-archive", offset], () => blogArchive(offset));
});
study.get("/blog/archive", async (req, res) => {
  const user = await googleAuth.verifyRequest(req);
  res.set("Cache-Control", "private, no-store");
  requireFeedFilterSignIn(user, req.query);
  const { offset } = pageOf({ offset: req.query.offset });
  const page = await cachedReader(["blog-archive", offset], () => blogArchive(offset));
  const states = page.items.length ? await blogFeed.states(page.items.map(item => item.id), user) : [];
  const byId = new Map(states.map(state => [String(state.id), state]));
  res.json({...page, items: page.items.filter(item => byId.has(String(item.id))).map(item => ({...item, ...byId.get(String(item.id))}))});
});
study.use("/bookmarks", bookmarksRoutes);
study.get("/notebook/shared/:token", async (req, res) => {
  res.set({
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  });
  res.json(await notebookShare.read(req.params.token));
});
study.use("/community", (req, res, next) => {
  if ((req.method === "GET" || req.method === "HEAD") && /^\/(?:media\/[^/]+|profile-photo\/[^/]+\/[^/]+)$/.test(req.path)) {
    return communityRoutes.pages(req, res, next);
  }
  next();
});
study.use("/memorization", memorizationRoutes);
study.use("/payments", paymentsRoutes);
study.use("/notebook", notebookRoutes);
study.use("/community", communityRoutes.api);
study.use("/login", loginRoutes);
study.use("/user-settings", userSettingsRoutes);
study.use("/comments", commentsRoutes);
study.use("/blog-comments", blogCommentsRoutes);
study.use("/likes", likesRoutes);
study.use("/content-items", contentItemsRoutes);
study.use("/content-translations", contentTranslationsRoutes);
export async function communityReading(id: string, user: {uid:string}|null) {
  const domain = community;
  const post = await domain.post(id, user);
  if (post.kind === "article") {
    post.html = utilsModule.articleBodyHtml(post.html);
    Object.assign(post, await homeArticles.forArticle(post.id));
  }
  return { ...post, social: postMetadata(post), moderationEnabled: domain.moderationEnabled() };
}

export async function communityPage(parts: string[], req: express.Request) {
  await initialize();
  const domain = community,
    auth = googleAuth;
  const user = await auth.verifyRequest(req).catch(() => null);
  if (parts.length === 2 && parts[1] === "moderation") {
    if (!user) throw new HttpError(401, "Please sign in to open moderation.");
    if (!domain.moderationEnabled()) return {redirect:"/community/mine"};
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
    return domain.feed({ ...req.query, kind:String(req.query.filter || req.query.kind || ""), scope: parts[1] || "everyone" }, user);
  throw Object.assign(new Error("Unknown Community page"), { status: 404 });
}

import express, { type RequestHandler } from "express";
import { pool, rows, settings } from "../db.js";
import { shared } from "../shared.js";
import { syncPost, syncAuthor } from "./communityIndex.js";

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
    const books = await rows("SELECT * FROM books ORDER BY ordinal,id");
    globals.books = books;
    globals.commentaries = books.filter(
      (b) => b.type === "tafsir" || b.type === "trans",
    );
    globals.booksByAlias = new Map(books.map((book) => [book.alias, book]));
    await shared("./lib/Surahs").load();
    // Legacy domain services call these two hooks after a committed publication.
    // Install the IslamDB backend before mounting any writer.
    Object.assign(shared("./lib/CommunitySearchIndex"), {
      syncPost,
      syncAuthor,
    });
  })().catch((err) => {
    initialized = undefined;
    throw err;
  }));
}
export const study = express.Router();
study.use(async (_req, _res, next) => {
  await initialize();
  next();
});
study.use(
  express.json({ limit: "5mb" }),
  express.urlencoded({ extended: false, limit: "1mb" }),
  shared("cookie-parser")(),
);
study.use(studyTools);
study.post("/bookmarks/metadata", (req,res,next)=>{ req.url="/metadata"; return shared("./routes/bookmarks")(req,res,next); });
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
const owners: Record<string, string> = {
  payments: "payments",
  notebook: "notebook",
  memorization: "quranMemorization",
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
  if (parts[1] === "p" && parts.length === 3)
    return domain.post(parts[2], user);
  if (parts[1]?.startsWith("@")) {
    if (parts.length === 3) {
      const post=await domain.post(parts[2], user);
      return post.url?.startsWith("/community/p/") ? {redirect:post.url} : post;
    }
    if (parts.length === 2) return domain.profile(parts[1].slice(1), user);
  }
  if (parts.length === 1 || ["following", "mine"].includes(parts[1]))
    return domain.feed({ ...req.query, kind:req.query.filter || req.query.kind, scope: parts[1] || "everyone" }, user);
  throw Object.assign(new Error("Unknown Community page"), { status: 404 });
}

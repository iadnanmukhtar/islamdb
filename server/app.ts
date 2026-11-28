import { bookCatalog } from "./services/bookCatalog.js";
import { hadithOutline } from "./services/hadithNavigation.js";
import { libraryHome, randomReading } from "./services/libraryHome.js";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { createHash } from "node:crypto";
import {
  HttpError,
  integer,
  pageOf,
  rows,
  settings as appSettings,
} from "./db.js";
import { articles, catalog, mushaf, reader, sharhOutline } from "./services/reader.js";
import { shared } from "./shared.js";
import { search } from "./services/searchService.js";
import { quranResource } from "./services/quran.js";
import { study, communityPage, initialize } from "./services/studyGateway.js";

process.env.CACHE_DISK = "false";
export const app = express();
app.disable("x-powered-by");
app.disable("etag");
app.use("/api/v1", cors({ exposedHeaders: ["ETag"] }), (req, res, next) => {
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  next();
});
const initializeDomain: express.RequestHandler = async (_req,_res,next) => {await initialize();next();};
app.use((req,res,next)=>{
  if(req.path === "/.well-known/webfinger" || req.path.startsWith("/activitypub/"))
    return initialize().then(()=>shared("./routes/activitypub")(req,res,next)).catch(next);
  next();
});
const paymentRoutes=shared("./routes/payments");
app.post(["/api/payments/webhook","/quran/api/payments/webhook","/api/v1/payments/webhook"], initializeDomain,express.raw({type:"application/json",limit:"1mb"}),(req,res,next)=>{
  Object.assign(req,{rawBody:req.body});
  req.url="/webhook";
  return paymentRoutes(req,res,next);
});
app.use("/quran/api/memorization",initializeDomain,express.json(),(_req,res,next)=>{
  const send=res.json.bind(res);
  res.json=body=>{
    for(const review of [body,body?.next_review]) {
      if(review?.ayah?.attempt_token)review.attempt_token=review.ayah.attempt_token;
    }
    return send(body);
  };
  next();
},shared("./routes/quranMemorization"));
app.get(["/quran/api/proxy/quran-audio/:resource","/api/v1/proxy/quran-audio/:resource"],initializeDomain,(req,res,next)=>{
  if(!["recitations","passage"].includes(String(req.params.resource)))return res.sendStatus(404);
  req.url=req.originalUrl.slice(req.originalUrl.indexOf("/quran-audio/"));
  return shared("./routes/proxy")(req,res,next);
});
const api = express.Router();
app.use("/api/v1", api);
function sendPublic(res: express.Response, data: unknown) {
  const body = JSON.stringify(data);
  res.set({
    ETag: '"' + createHash("sha256").update(body).digest("base64url") + '"',
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
  });
  res.type("application/json").send(body);
}
api.get("/announcements/masjidalhusna",async (_req,res)=>{
  const upstream=await fetch("https://masjidal.com/api/v2/masjids/5AvPx2KX?date_end=2024-06-21&date_start=2024-06-11&expand=slideshow,announcements",{signal:AbortSignal.timeout(8000)});
  if(!upstream.ok) throw new HttpError(503,"Announcements unavailable");
  res.set("Cache-Control","public, max-age=300").json(await upstream.json());
});
api.use("/quran-library",shared("./lib/QuranPublication").router);
api.get("/mcp-schema", (_req,res)=>{
  const mcp=shared("./lib/HadithMcp");
  res.json({serverInfo:{name:mcp.SERVER_NAME,version:mcp.SERVER_VERSION},protocolVersion:mcp.PROTOCOL_VERSION,tools:mcp.TOOLS});
});
api.get("/account/config", (_req, res) => {
  res.json({
    googleClientId:
      appSettings.google?.clientId || appSettings.google?.client_id || "",
  });
});
api.get("/catalog/:collection", async (req, res) => {
  if (!["hadith", "history", "sharh", "tafsir", "translation", "mushaf"].includes(req.params.collection))
    throw new HttpError(404, "Unknown collection");
  sendPublic(res, await bookCatalog(req.params.collection));
});
api.get("/library/:area", async (req, res) => {
  if (!["hadith", "quran"].includes(req.params.area))
    throw new HttpError(404, "Unknown library");
  res.json(await libraryHome(req.params.area === "quran"));
});
api.get("/library-reminder", async (_req, res) =>
  res.json(await randomReading()),
);
api.get("/sunnah", async (req, res) => {
  await initialize();
  const reminder = await shared("./lib/SunnahReminder").get({
    day: req.query.day,
    id: req.query.id,
    another: req.query.another === "1",
  });
  const format = shared("./lib/Utils").heroReadingText;
  res.json(
    reminder && {
      ...reminder,
      arabic: format(reminder.body),
      english: format(reminder.body_en),
    },
  );
});
api.get("/health", (_req, res) => {
  res.json({ service: "IslamDB", apiVersion: 1 });
});
api.get("/search", async (req, res) => {
  res.json(await search(req.query.q, req.query, pageOf(req.query)));
});
api.get("/reader/quran/drawer", initializeDomain, (req, res, next) =>
  shared("./lib/QuranNavigationRail").data(req, res, next));
api.get("/reader/quran/navigate", initializeDomain, (req, res, next) =>
  shared("./lib/QuranNavigationRail").navigate(req, res, next));
api.get("/reader/quran/page-data/:page", async (req, res) => {
  sendPublic(res, await mushaf(req.params.page));
});
api.get("/reader/quran/page-batch/:pages", async (req, res) => {
  const pages = req.params.pages.split(",");
  if (pages.length > 5)
    throw new HttpError(400, "Request at most five pages at once");
  sendPublic(res, await Promise.all(pages.map(mushaf)));
});
api.get("/reader/quran/audio/:surah/:ayah", async (req, res) => {
  const s = integer(req.params.surah, 1, 114),
    a = integer(req.params.ayah, 0, 286);
  sendPublic(
    res,
    await rows(
      `SELECT r.slug,r.reciter_name,t.audio_url,g.start_ms,g.end_ms FROM quran_recitation_segments g
    JOIN quran_recitations r ON r.id=g.recitation_id AND r.enabled=1 JOIN quran_recitation_tracks t ON t.recitation_id=r.id
    AND t.surah=g.surah WHERE g.surah=? AND g.ayah=? ORDER BY r.ordinal,r.id`,
      [s, a],
    ),
  );
});
api.use("/reader/quran", async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD")
    throw new HttpError(405, "Read-only resource");
  sendPublic(res, await quranResource(req));
});
api.get("/reader/sharh/:alias/outline", async (req, res) =>
  sendPublic(res, await sharhOutline(req.params.alias, typeof req.query.book === "string" ? req.query.book : undefined)),
);
api.get("/reader/hadith/:alias/outline{/:chapter}", async (req, res) =>
  sendPublic(res, await hadithOutline(req.params.alias, req.params.chapter)),
);
api.get("/reader/autocomplete", async (req, res) => {
  res.json(await search(req.query.q, {}, { size: 8, offset: 0 }));
});
api.get("/pages{/*path}", async (req, res) => {
  const parts = req.params.path || [];
  const bookHeading =
    parts.length > 1 &&
    /^\d+(?:\.\d+)?$/.test(parts[1]) &&
    !["quran", "sharh"].includes(parts[0]);
  const page = pageOf({
    ...req.query,
    limit:
      req.query.limit ??
      (bookHeading
        ? String(appSettings.search?.itemsPerPage || 50)
        : undefined),
    offset: req.query.offset ?? req.query.o,
  });
  if (
    bookHeading &&
    req.query.o !== undefined &&
    req.query.offset === undefined
  )
    page.offset = Math.floor(page.offset / page.size) * page.size;
  if (
    (!parts.length || parts.join("/") === "quran") &&
    req.query.q !== undefined
  ) {
    res.json(
      await search(
        req.query.q,
        parts[0] === "quran" ? { ...req.query, corpus: "quran" } : req.query,
        page,
      ),
    );
    return;
  }
  if (parts.join("/") === "books" && req.query.type !== undefined) {
    if (
      typeof req.query.type !== "string" ||
      !["hadith", "sirah", "tafsir", "trans", "sharh", "quran"].includes(
        req.query.type,
      )
    )
      throw new HttpError(400, "Unknown collection");
    sendPublic(res, await catalog(page, req.query.type));
    return;
  }
  if (parts[0] === "blog" && parts.length <= 2) {
    res.json(await articles(parts[1], page));
    return;
  }
  if (parts[0] === "community") {
    res.json(await communityPage(parts, req));
    return;
  }
  const route = parts.join("/");
  if (
    ["settings", "quran/settings", "bookmarks", "quran/review"].includes(route)
  ) {
    await initialize();
    const user = await shared("./lib/GoogleAuth").verifyRequest(req);
    const settings = user
      ? await shared("./lib/UserSettings").getSettings(user.uid)
      : {};
    if (route === "quran/review")
      res.json({
        signedIn: !!user,
        progress: user
          ? await shared("./lib/QuranAyahMemorization").progress(user.uid)
          : null,
      });
    else
      res.json(
        route === "bookmarks"
          ? { bookmarks: settings.bookmarks || {} }
          : { settings },
      );
    return;
  }
  sendPublic(
    res,
    await reader(
      parts,
      page,
      typeof req.query.book === "string" ? req.query.book : undefined,
    ),
  );
});
api.use(study);
app.use((_req, res) => {
  res
    .status(404)
    .set("Cache-Control", "no-store")
    .json({ error: "Unknown URL" });
});
const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status =
    err instanceof URIError
      ? 400
      : Number.isInteger(err.status) && err.status >= 400 && err.status <= 599
        ? err.status
        : 503;
  if (status >= 500) console.error("IslamDB API failure", err.code || err.name);
  res
    .status(status)
    .set("Cache-Control", "no-store")
    .json({ error: status === 503 ? "Service unavailable" : err.message });
};
app.use(errors);

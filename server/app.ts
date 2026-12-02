import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { HttpError, settings as appSettings } from "./db.js";
import { shared } from "./shared.js";
import { initialize, initializeDomain, study } from "./features/study/studyGateway.js";
import { libraryRoutes } from "./features/library/routes.js";
import { quranRoutes } from "./features/quran/routes.js";
import { searchRoutes } from "./features/search/routes.js";
import { publicationFeed } from "./features/seo/publications.js";
import { sitemapRoutes } from "./features/seo/sitemaps.js";
import { readerRoutes } from "./features/reader/routes.js";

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
api.get("/health", (_req, res) => {
  res.json({ service: "IslamDB", apiVersion: 1 });
});
api.get("/publications/feed", async (req, res) => {
  res.type("application/atom+xml").send(await publicationFeed(req.query.origin));
});
api.use(sitemapRoutes, libraryRoutes, searchRoutes, quranRoutes, readerRoutes);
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

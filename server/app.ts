import { withCanonicalModel } from "./features/library/canonicalModel.js";
import { translationAccess } from "./features/quran/translationAccess.js";
import { cachedReader, sendCachedReader } from "./http/readerCache.js";
import adminAccess from "./features/account/services/AdminAccess.js";
import paymentsRoutes from "./features/account/api/paymentsRoutes.js";
import proxyRoutes from "./features/quran/api/proxyRoutes.js";
import quranPublication from "./features/quran/services/QuranPublication.js";
import hadithMcp from "./features/mcp/services/HadithMcp.js";
import { memorizationRoutes } from "./features/study/memorizationRoutes.js";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { queryRequest } from "./slowQuery.js";
import { queryLogUrl, readerUrlHeader } from "./http/queryUrl.js";
import { logFailure } from "./logFailure.js";
import { mcpRoutes } from "./features/mcp/routes.js";
import { HttpError, settings as appSettings } from "./db.js";
import { initializeDomain, study } from "./features/study/studyGateway.js";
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
// Some shared routers send a 5xx response directly instead of calling next(error).
const reportedFailures = new WeakSet<express.Response>();
app.use((req, res, next) => {
  res.once("finish", () => {
    if (res.statusCode >= 500 && !reportedFailures.has(res)) {
      logFailure("IslamDB API returned a server error", undefined, {
        method: req.method, route: req.route?.path ?? "(before route match)", status: res.statusCode,
      });
    }
  });
  const apiUrl = queryLogUrl(req.originalUrl) ?? "/";
  const url = queryLogUrl(req.get(readerUrlHeader)) ?? apiUrl;
  const flushKeys = req.get("x-reader-cache-trace") === "1" ? new Set<string>() : undefined;
  queryRequest.run({ flushKeys, url, apiUrl: url === apiUrl ? undefined : apiUrl }, next);
});
app.use("/api/v1", cors({ exposedHeaders: ["ETag", "X-Reader-Retention", "X-Reader-Content"] }), (req, res, next) => {
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (req.get("x-islamdb-reader-fresh") !== "1") return next();
  return adminAccess.authorize(req, res, () => {
    const context = queryRequest.getStore();
    if (context) context.freshReader = true;
    next();
  });
});
app.use("/mcp", mcpRoutes);
const paymentRoutes=paymentsRoutes;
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
},memorizationRoutes);
app.get(["/quran/api/proxy/quran-audio/:resource","/api/v1/proxy/quran-audio/:resource"],initializeDomain,(req,res,next)=>{
  if(!["recitations","passage"].includes(String(req.params.resource)))return res.sendStatus(404);
  req.url=req.originalUrl.slice(req.originalUrl.indexOf("/quran-audio/"));
  return proxyRoutes(req,res,next);
});
const api = express.Router();
app.use("/api/v1", translationAccess, (_req, _res, next) => withCanonicalModel(next), api);
api.get("/announcements/masjidalhusna",async (_req,res)=>{
  await sendCachedReader(res, ["announcements", "masjidalhusna"], async () => {
    const upstream = await fetch(appSettings.upstreams.announcementsUrl, {signal:AbortSignal.timeout(8000)});
    if (!upstream.ok) throw new HttpError(503, "Announcements unavailable", {cause: new Error("Upstream HTTP " + upstream.status)});
    return upstream.json();
  });
});
api.use("/quran-library",quranPublication.router);
api.get("/mcp-schema", (_req,res)=>{
  const mcp=hadithMcp;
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
  const origin = appSettings.publication.publicOrigin || req.query.origin;
  res.type("application/atom+xml").send(await cachedReader(["publication-feed", origin, appSettings.publication.websubHub], () => publicationFeed(origin), "activity-references-v2"));
});
api.use(sitemapRoutes, libraryRoutes, searchRoutes, quranRoutes, readerRoutes);
api.use(study);
app.use((_req, res) => {
  res
    .status(404)
    .set("Cache-Control", "no-store")
    .json({ error: "Unknown URL" });
});
const errors: ErrorRequestHandler = (err, req, res, next) => {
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
  if (status >= 500) {
    reportedFailures.add(res);
    logFailure("IslamDB API failure", err, {
      method: req.method,
      route: req.route?.path ?? "(before route match)",
      status,
    });
  }
  res
    .status(status)
    .set("Cache-Control", "no-store")
    .json({ error: status === 503 ? "Service unavailable" : err.message });
};
app.use(errors);

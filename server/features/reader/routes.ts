import { canonicalHadithPath } from "../../../shared/canonical-hadith-routes.js";
import { canonicalHadithEnabled } from "../../../scripts/config.js";
import { canonicalPathRevision, canonicalTocRevision } from "../../../shared/hadith-toc/revision.js";
import { resolveBookRedirect } from "../../../shared/book-redirects.js";
import { queryRequest } from "../../slowQuery.js";
import googleAuth from "../account/services/GoogleAuth.js";
import blogFeed from "../community/services/BlogFeed.js";
import userSettings from "../account/services/UserSettings.js";
import quranAyahMemorization from "../quran/services/QuranAyahMemorization.js";
import { cachedReader } from "../../http/readerCache.js";
import { Router } from "express";
import { HttpError, pageOf, settings as appSettings } from "../../db.js";
import { sendPublic } from "../../http/sendPublic.js";
import { articles, importedArticleId } from "../community/articles.js";
import { hadithOutline } from "../hadith/hadithNavigation.js";
import { bookRedirectCatalog, canonicalBookPath, catalog } from "../library/books.js";
import { search } from "../search/searchService.js";
import { sharhOutline } from "../sharh/sharh.js";
import { communityPage, communityReading, initialize } from "../study/studyGateway.js";
import { canonicalReaderHeadings, selectCanonicalHeadings } from "../library/canonicalHadithToc.js";
import { reader } from "./reader.js";

export const readerRoutes = Router();

readerRoutes.get("/reader/sharh/:alias/outline", async (req, res) => {
  const { alias } = req.params;
  const book = typeof req.query.book === "string" ? req.query.book : undefined;
  sendPublic(res, await cachedReader(["sharh-outline", alias, book], () => sharhOutline(alias, book)), true);
});
readerRoutes.get("/reader/hadith/:alias/outline{/:chapter}", async (req, res) => {
  const { alias, chapter } = req.params;
  if (!canonicalHadithEnabled && alias.toLowerCase() === "index") throw new HttpError(404, "Book not found");
  const outline = async () => alias === "index"
    ? {items: selectCanonicalHeadings(await canonicalReaderHeadings(alias), chapter)}
    : hadithOutline(alias, chapter);
  sendPublic(res, alias === "index" ? await outline() : await cachedReader(["hadith-outline", alias, chapter], outline), true);
});
readerRoutes.get("/reader/book-redirect", async (req,res) => {
  await initialize();
  const path = String(req.query.path || "");
  res.json({path: resolveBookRedirect(path, bookRedirectCatalog())});
});
readerRoutes.get("/pages{/*path}", async (req, res) => {
  const parts = req.params.path || [];
  if (!canonicalHadithEnabled && canonicalHadithPath("/" + parts.join("/"))) throw new HttpError(404, "Page not found");
  const canonical = canonicalBookPath("/" + parts.join("/"));
  if (canonical) return res.json({canonicalHref:canonical});
  const bookHeading =
    parts.length > 1 &&
    (/^\d+(?:\.\d+)?$/.test(parts[1]) || (parts[1] === "canonical" && parts.length === 3)) &&
    !["quran", "sharh"].includes(parts[0]);
  const page = pageOf({
    ...req.query,
    limit:
      req.query.limit ??
      (bookHeading
        ? String(appSettings.search.itemsPerPage)
        : undefined),
    offset: req.query.offset ?? req.query.o,
  });
  if (bookHeading && typeof req.query.passage === "string") page.passage = req.query.passage;
  if ((bookHeading || parts[0] === "sharh" || (parts.length === 1 && parts[0].includes(":"))) && req.query.limit !== undefined) page.explicitLimit = true;
  if (
    bookHeading &&
    req.query.o !== undefined &&
    req.query.offset === undefined
  ) {
    page.requestedOffset = page.offset;
    page.offset = Math.floor(page.offset / page.size) * page.size;
  }
  if (
    (!parts.length || parts.join("/") === "quran") &&
    req.query.q !== undefined
  ) {
    res.json(
      await search(
        req.query.q,
        parts[0] === "quran" && !req.query.b && !req.query.tafsir && !req.query.corpus && !req.query.book ? { ...req.query, b: ["quran", "tafsir"] } : req.query,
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
    sendPublic(res, await cachedReader(["catalog", page, req.query.type, ...(!canonicalHadithEnabled && req.query.type === "hadith" ? ["original-only"] : [])], () => catalog(page, String(req.query.type))), true);
    return;
  }
  if (parts[0] === "blog" && parts.length <= 2) {
    if (!parts[1]) {
      res.json(await articles(page));
      return;
    }
    await initialize();
    const id = await importedArticleId(parts[1]);
    const user = await googleAuth.verifyRequest(req).catch(() => null);
    const post = await communityReading(id, user);
    const [state] = await blogFeed.states([post.id], user);
    res.set("Cache-Control", "private, no-store").json({ ...post, ...state, blogCommentSlug: parts[1], published_at: post.publishedAt });
    return;
  }
  if (parts[0] === "community") {
    res.set("Cache-Control", "private, no-store").json(await communityPage(parts, req));
    return;
  }
  const route = parts.join("/");
  if (
    ["settings", "quran/settings", "bookmarks", "quran/review"].includes(route)
  ) {
    await initialize();
    const user = await googleAuth.verifyRequest(req);
    const settings = user
      ? await userSettings.getSettings(user.uid)
      : null;
    if (route === "quran/review")
      res.json({
        signedIn: !!user,
        progress: user
          ? await quranAyahMemorization.progress(user.uid)
          : null,
      });
    else
      res.json(
        route === "bookmarks"
          ? { bookmarks: settings?.bookmarks || {} }
          : { settings: settings || {} },
      );
    return;
  }
  const source = typeof req.query.book === "string" ? req.query.book : undefined;
  const context = queryRequest.getStore();
  if (context && parts[0] === "quran" && parts[1] === "tafsir") context.tafsirRead = true;
  const build = () => reader(parts, page, source);
  const sheet = parts.length === 3 && parts[0] === "quran" && parts[1] === "page";
  let responseVersion = "public-markdown";
  if (parts[0] === "quran") {
    if (parts[1] === "tafsir") responseVersion = "tafsir-portable-arabic";
  } else {
    const prefix = parts[0]?.includes(":") ? "hadith-similar-sections-" : "hadith-location-books-";
    const canonicalPage = parts.length === 3 && parts[1] === "canonical";
    responseVersion = prefix + (canonicalPage ? canonicalTocRevision : canonicalPathRevision);
  }
  if ((parts.length === 1 && !parts[0].includes(":")) || (parts[1] === "tafsir" && (parts[3] === "juz" || parts.length === 6)))
    responseVersion += "-book-shortcuts-v2";
  // Off mode can still serve ordinary warm pages from before the flag existed.
  // On mode has its own namespace for payloads that require the optional metadata.
  if (canonicalHadithEnabled && parts[0] && !["quran", "sharh", "books"].includes(parts[0]) && !/^(?:quran|passage):/.test(parts[0]))
    responseVersion += "-canonical-enabled";
  if (!canonicalHadithEnabled && (!parts.length || parts[0] === "books")) responseVersion += "-original-catalog";
  const data = (sheet || parts[0] === "index") ? await build() : await cachedReader(["page", parts, page, source], build, responseVersion);
  sendPublic(res, data, true);
});

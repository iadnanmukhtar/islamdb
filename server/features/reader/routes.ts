import { canonicalModel } from "../library/canonicalModel.js";
import { irabRevision } from "../quran/irab.js";
import { standaloneHistoryAlias } from "../../../shared/book-path.js";
import { bookExplanations } from "../sharh/readerExplanations.js";
import { sendPublic, setReaderPolicy } from "../../http/sendPublic.js";
import shell from "../../../shared/cache-policy/reader-shell.json" with { type: "json" };
import { createHash } from "node:crypto";
import { canonicalHeadingPath } from "../../../shared/hadith-toc/paths.js";
import { queryRequest } from "../../slowQuery.js";
import googleAuth from "../account/services/GoogleAuth.js";
import blogFeed from "../community/services/BlogFeed.js";
import userSettings from "../account/services/UserSettings.js";
import quranAyahMemorization from "../quran/services/QuranAyahMemorization.js";
import { sendCachedReader, traceReaderKeys } from "../../http/readerCache.js";
import { Router } from "express";
import { HttpError, pageOf, settings as appSettings } from "../../db.js";
import { articles, importedArticleId } from "../community/articles.js";
import { similarHadithCards } from "../hadith/hadith.js";
import { hadithOutline } from "../hadith/hadithNavigation.js";
import { book, bookIdentity, catalog } from "../library/books.js";
import { readerRedirect } from "./legacyReaderPath.js";
import { searchRevision } from "../search/catalogSuggestions.js";
import { search } from "../search/searchService.js";
import { sharhOutline } from "../sharh/sharh.js";
import { communityPage, communityReading, initialize } from "../study/studyGateway.js";
import { canonicalReaderHeadings, selectCanonicalHeadings } from "../library/canonicalHadithToc.js";
import { mushafCacheEntry } from "../quran/passages.js";
import { passageResponseVersion } from "../quran/studyOutline.js";
import { reader } from "./reader.js";
import runtime from "../../runtime.js";

export const readerRoutes = Router();

const shellRevision = createHash("sha256").update(JSON.stringify(shell)).digest("hex");
readerRoutes.get("/reader/shell/:part", async (req, res) => {
  if (!Object.hasOwn(shell, req.params.part)) throw new HttpError(404, "Unknown shell content");
  const part = req.params.part as keyof typeof shell;
  await sendCachedReader(res, ["shell", part], async () => shell[part], shellRevision);
});
readerRoutes.get("/reader/sharh/:alias/outline", async (req, res) => {
  const { alias } = req.params;
  const book = typeof req.query.book === "string" ? req.query.book : undefined;
  await sendCachedReader(res, ["sharh-outline", alias, book], () => sharhOutline(alias, book), "sharh-outline-intros-v2");
});
readerRoutes.get("/reader/hadith/:alias/outline{/:chapter}", async (req, res) => {
  const { alias, chapter } = req.params;
  const outline = async () => alias === "index"
    ? {items: selectCanonicalHeadings(await canonicalReaderHeadings(alias), chapter)}
    : hadithOutline(alias, chapter);
  await sendCachedReader(res, ["hadith-outline", alias, chapter], outline, alias === "index" ? canonicalModel().revision : undefined);
});
readerRoutes.get("/reader/hadith/:alias/shuruh", async (req, res) => {
  const owner = await book(req.params.alias);
  if (owner.type !== "hadith") throw new HttpError(404, "Unknown hadith book");
  sendPublic(res, { items: await bookExplanations(owner) });
});
readerRoutes.get("/reader/hadith/:alias/similar/:num", async (req, res) => {
  await initialize();
  await sendCachedReader(res, ["similar-hadith", req.params.alias, req.params.num], () => similarHadithCards(req.params.alias, req.params.num), "parent-tag-v1-" + canonicalModel().revision);
});
readerRoutes.get("/reader/book-redirect", async (req,res) => {
  await initialize();
  const requested = String(req.query.path || "");
  const path = await readerRedirect(requested);
  const alias = requested.slice(1).split(/[:/]/, 1)[0].toLowerCase();
  res.json({ path, knownBook: !!path || runtime.booksByAlias.has(alias) });
});
readerRoutes.get("/pages{/*path}", async (req, res) => {
  // Express includes a final empty wildcard segment for a trailing slash.
  const path = req.params.path || [];
  const parts = path.at(-1) === "" && canonicalHeadingPath("/" + path.slice(0, -1).join("/"))
    ? path.slice(0, -1) : path;
  await initialize();
  const canonical = await readerRedirect("/" + parts.join("/"));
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
    const filters = parts[0] === "quran" && !req.query.b && !req.query.tafsir && !req.query.corpus && !req.query.book
      ? { ...req.query, b: ["quran", "tafsir"] } : req.query;
    await sendCachedReader(res, ["search", filters, page], () => search(req.query.q, filters, page), searchRevision());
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
    const data = await catalog(page, req.query.type);
    setReaderPolicy(res, data.items.length ? "library" : "else");
    sendPublic(res, data);
    return;
  }
  if (parts[0] === "blog" && parts.length <= 2) {
    if (!parts[1]) {
      await sendCachedReader(res, ["article-list", page], () => articles(page));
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
  const deferSimilar = parts.length === 1 && parts[0].includes(":") && req.query.similar === "defer";
  const build = () => reader(parts, page, source, deferSimilar);
  const sheet = parts.length === 3 && parts[0] === "quran" && parts[1] === "page";
  const reference = parts[0]?.split(":", 2);
  // A warm page skips its nested book lookup. Trace that specific metadata
  // entry as well, so refreshing a title never requires evicting every book.
  if (context?.flushKeys) {
    const alias = reference?.[0];
    const scoped = parts[1];
    if (alias === "sharh" && scoped)
      traceReaderKeys(context.flushKeys, bookIdentity(scoped, "sharh", parts.length > 2));
    else if (alias === "quran" && scoped && runtime.booksByAlias.has(scoped))
      traceReaderKeys(context.flushKeys, bookIdentity(scoped, "trans"));
    else if (alias && runtime.booksByAlias.has(alias))
      traceReaderKeys(context.flushKeys, bookIdentity(alias));
  }
  const responseVersion = parts[0] === "quran" && parts.includes("introduction") ? "quran-book-introduction-v2"
    : parts.includes("introduction") ? "book-introduction-articles-v3"
    : parts[0] === "sharh" ? "sharh-introduction-navigation-v4"
    : parts[0] === "quran" && (/^\d+$/.test(parts[1]) || parts.at(-2) === "juz") ? passageResponseVersion
    : parts[0] === "quran" ? (parts[1] === "tafsir" ? irabRevision : parts.length === 2 ? "quran-book-details-v2" : "public-markdown")
    : bookHeading && parts[1] !== "canonical" ? "book-heading-introductions-v4-" + canonicalModel().revision
    : parts.length === 1 && reference?.length === 1 ? "book-contents-intros-v1-" + canonicalModel().revision
    : reference?.length === 2 && reference[0] === standaloneHistoryAlias ? "history-passage-v2-" + appSettings.search.itemsPerPage
    : reference?.length !== 2 ? "hadith-location-shuruh-v1-" + canonicalModel().revision
    : (runtime.booksByAlias.get(reference[0])?.virtual ? "virtual-report-shuruh-v2-" : "hadith-detail-shuruh-v2-") + canonicalModel().revision;
  if (sheet) await sendCachedReader(res, ...mushafCacheEntry(parts[2]));
  else if (parts[0] === "index" && parts.length > 1) await sendCachedReader(res, ["index-page", parts, page, source], build, responseVersion);
  else await sendCachedReader(res, ["page", parts, page, source, ...(deferSimilar ? ["defer-similar"] : [])], build, responseVersion);
});

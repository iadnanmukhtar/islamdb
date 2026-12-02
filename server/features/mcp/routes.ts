import { corpusFetch, translationText } from "./corpus.js";
import express from "express";
import cors from "cors";
import { isIP } from "node:net";
import { shared } from "../../shared.js";
import { settings } from "../../db.js";
import { initializeDomain } from "../study/studyGateway.js";
import { lookupCommentary, mcpSearch } from "./search.js";
import { listSections, passage, page } from "./navigation.js";

const domain = shared("./lib/HadithMcp");
const productionTool = domain.callTool;
const baseUrls = {
  hadith: domain.normalizeBaseUrl(
    process.env.HADITHDB_MCP_HADITH_BASE_URL ||
      settings.site?.url ||
      shared("./lib/Utils").DEFAULT_HADITH_BASE_URL,
  ),
  quran: domain.normalizeBaseUrl(
    process.env.HADITHDB_MCP_QURAN_BASE_URL ||
      settings.site?.quranUrl ||
      shared("./lib/Utils").DEFAULT_QURAN_BASE_URL,
  ),
};
const navigation = new Map(
  Object.entries({
    list_quran_sections: listSections,
    lookup_quran_passage: passage,
    lookup_quran_page: page,
  }),
);

// Keep nested research calls on the same IslamDB data providers as individual calls.
async function callTool(
  name: string,
  args: Record<string, any>,
  context: Record<string, any>,
) {
  const providers = {
    ...context,
    fetch: context.fetch || corpusFetch,
    baseUrls,
    search: mcpSearch,
    commentarySearch: mcpSearch,
  };
  const navigate = navigation.get(name);
  let data;
  if (navigate) data = await navigate(args, baseUrls.quran);
  else if (name === "lookup_quran_translation") {
    const alias = args.translation.trim();
    const owner = (
      globalThis as typeof globalThis & {
        booksByAlias: Map<string, Record<string, any>>;
      }
    ).booksByAlias.get(alias);
    if (owner?.source !== "local") return productionTool(name, args, providers);
    const { book } = (await productionTool("lookup_book", { alias }, providers))
      .structuredContent;
    if (!book.roles.includes("trans"))
      throw new Error(
        "Choose a translation alias from list_books with type trans.",
      );
    if (args.ayah === 0 && args.surah !== 1)
      throw new Error("Ayah 0 is valid only for Surah 1.");
    const reference = `quran:${args.surah}:${args.ayah}`;
    data = {
      book,
      reference,
      url: `${baseUrls.quran}/quran/${encodeURIComponent(alias)}/${reference}`,
      text_english: await translationText(owner, args.surah, args.ayah),
    };
  } else if (name === "lookup_hadith_commentary")
    data = await lookupCommentary(
      args.id,
      args.response_profile,
      baseUrls.hadith,
    );
  else if (name === "research_quran_ayah" || name === "research_islamic_topic")
    data = await shared("./lib/HadithMcpResearch").research(
      name,
      args,
      providers,
      callTool,
    );
  else return productionTool(name, args, providers);
  return {
    structuredContent: data,
    content: [{ type: "text", text: JSON.stringify(data) }],
  };
}
domain.callTool = callTool;

export const mcpRoutes = express.Router();
mcpRoutes.use(
  cors({
    methods: ["POST", "OPTIONS"],
    allowedHeaders: [
      "Accept",
      "Content-Type",
      "MCP-Protocol-Version",
      "X-Request-ID",
    ],
    exposedHeaders: ["MCP-Protocol-Version", "X-Request-ID"],
    preflightContinue: true,
  }),
  (req, _res, next) => {
    const peer = req.socket.remoteAddress;
    const client = req.get("x-islamdb-client-ip");
    if (
      client &&
      isIP(client) &&
      ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer || "")
    )
      Object.assign(req, { clientIp: client });
    next();
  },
  express.json({ limit: "64kb" }),
  initializeDomain,
  shared("./routes/mcp"),
);

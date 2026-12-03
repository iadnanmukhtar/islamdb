import type { Request } from "express";
import { settings } from "../../db.js";
import utils from "../reader/services/Utils.js";
import hadithMcp from "./services/HadithMcp.js";
import { corpusFetch } from "./corpus.js";
import { mcpSearch } from "./search.js";

const baseUrls = {
  hadith: hadithMcp.normalizeBaseUrl(
    process.env.HADITHDB_MCP_HADITH_BASE_URL ||
      settings.site?.url ||
      utils.DEFAULT_HADITH_BASE_URL,
  ),
  quran: hadithMcp.normalizeBaseUrl(
    process.env.HADITHDB_MCP_QURAN_BASE_URL ||
      settings.site?.quranUrl ||
      utils.DEFAULT_QURAN_BASE_URL,
  ),
};

export function toolProviders(req: Request) {
  return { req, baseUrls, fetch: corpusFetch, search: mcpSearch, commentarySearch: mcpSearch };
}

import type { Request } from "express";
import Utils from "../../reader/services/Utils.js";
import { HttpError } from "../../../db.js";
export interface FetchOptions {
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
}
export const SERVER_VERSION = "0.10.0";
const FETCH_TIMEOUT_MS = 30000;

export function normalizeBaseUrl(value: unknown) {
  let url;
  try {
    url = new URL(String(value));
  } catch (err) {
    throw new Error(`Invalid HadithDB base URL: ${value}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new Error(`HadithDB base URL must use http or https: ${value}`);
  url.pathname = url.pathname.replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

export function baseUrls(req?: Partial<Request>) {
  return {
    hadith: normalizeBaseUrl(
      process.env.HADITHDB_MCP_HADITH_BASE_URL ||
        Utils.hadithBaseUrl(req) ||
        Utils.DEFAULT_HADITH_BASE_URL,
    ),
    quran: normalizeBaseUrl(
      process.env.HADITHDB_MCP_QURAN_BASE_URL ||
        Utils.quranBaseUrl(req) ||
        Utils.DEFAULT_QURAN_BASE_URL,
    ),
  };
}

export async function fetchJson(url: string, options: FetchOptions = {}) {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs || FETCH_TIMEOUT_MS,
  );
  try {
    const response = await (options.fetch || fetch)(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `HadithDB-MCP/${SERVER_VERSION} (+https://hadithunlocked.com)`,
      },
      redirect: "follow",
      signal: controller.signal,
    });
    const requestedOrigin = new URL(String(url)).origin;
    const responseOrigin = new URL(response.url || String(url)).origin;
    if (responseOrigin !== requestedOrigin)
      throw new Error("HadithDB refused a cross-origin data redirect.");
    const body = await response.text();
    if (!response.ok) {
      let detail = body.slice(0, 300).replace(/\s+/g, " ").trim();
      try {
        const parsed = JSON.parse(body);
        detail = parsed.error || parsed.message || detail;
      } catch (err) {}
      const error = new HttpError(
        response.status,
        `HadithDB returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
      );
      throw error;
    }
    try {
      return { data: JSON.parse(body), finalUrl: response.url || String(url) };
    } catch (err) {
      throw new Error("HadithDB returned a non-JSON response.");
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError")
      throw new Error("HadithDB request timed out.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

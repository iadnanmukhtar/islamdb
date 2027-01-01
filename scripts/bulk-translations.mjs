// Shared helpers for CLI translation scripts (ported from HadithDB bin/lib).
import axios from "axios";
import { settings } from "./config.ts";

const SUPPORTED_PROVIDERS = new Set(["deepseek", "openai"]);

export function trimToEmpty(value) {
  if (!value) return "";
  return typeof value === "string" ? value.trim() : value;
}

function isTruthy(value) {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === "string") return value.trim() !== "" && value.trim() !== "0";
  return true;
}

function optionValue(args, name) {
  const inline = args.find(argument => argument.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1);
  const index = args.indexOf(name);
  if (index < 0) return null;
  if (!args[index + 1] || args[index + 1].startsWith("--"))
    throw new Error(`${name} requires a value`);
  return args[index + 1];
}

export function readOptions(args) {
  const provider = trimToEmpty(optionValue(args, "--provider")).toLowerCase();
  if (provider && !SUPPORTED_PROVIDERS.has(provider))
    throw new Error("--provider must be deepseek or openai");
  const consumed = new Set();
  for (let index = 0; index < args.length; index++) {
    if (args[index] === "--provider" || args[index] === "--model") {
      consumed.add(index);
      consumed.add(index + 1);
    } else if (args[index].startsWith("--provider=") || args[index].startsWith("--model=")) {
      consumed.add(index);
    }
  }
  return {
    provider: provider || null,
    model: trimToEmpty(optionValue(args, "--model")) || null,
    positional: args.filter((_argument, index) => !consumed.has(index)),
  };
}

export function classicalIslamicLiteraturePrompt() {
  return `Treat the source as classical Islamic literature by default. Use the technical meanings established by the content type and its book context, especially for hadith, hadith headings, tafsir, sirah, fiqh, isnad, and rijal terminology. Preserve names, citations, honorifics, doctrinal and legal nuance, and the distinction between source text and commentary. Do not modernize, flatten, summarize, or add interpretation. In translated or transliterated personal names, render ibn/bin as "b." and bint as "bt.".`;
}

export function selectedModel(options = {}) {
  const targetLanguage = trimToEmpty(options.targetLanguage || "en").toLowerCase();
  const provider = trimToEmpty(
    options.provider || (targetLanguage === "en" ? "deepseek" : "openai"),
  ).toLowerCase();
  if (!SUPPORTED_PROVIDERS.has(provider))
    throw new Error(`Unsupported bulk translation provider: ${provider}`);
  const selected = provider === "deepseek" ? settings.deepSeek : settings.openAI;
  if (!isTruthy(selected?.key))
    throw new Error(`settings.${provider === "deepseek" ? "deepSeek" : "openAI"}.key is required`);
  const model = trimToEmpty(options.model || selected.model);
  if (!model)
    throw new Error(`settings.${provider === "deepseek" ? "deepSeek" : "openAI"}.model is required`);
  return { provider, model, key: selected.key };
}

export async function translate(prompt, options = {}) {
  const selected = selectedModel(options);
  const isDeepSeek = selected.provider === "deepseek";
  const data = {
    model: selected.model,
    messages: [
      { role: "system", content: classicalIslamicLiteraturePrompt() },
      { role: "user", content: prompt },
    ],
    ...(isDeepSeek ? { thinking: { type: "disabled" }, reasoning_effort: "none" } : {}),
  };
  const url = isDeepSeek
    ? "https://api.deepseek.com/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const response = await axios.post(url, data, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${selected.key}`,
    },
  });
  return response.data.choices[0].message.content;
}

export function replacePBUH(value) {
  if (!value) return value;
  let s = value.replace(
    /(?:\(\s*)?may\s+(?:Allah|God)\s+be\s+pleased\s+with\s+(?:the\s+)?Prophet(?:\s+Muhammad)?(?:\s*\))?/gi,
    " ﷺ ",
  );
  const arabicMark = "[\\u0610-\\u061A\\u0640\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]*";
  const pbuhArabic = new RegExp(
    `ص${arabicMark}ل${arabicMark}[ىي]${arabicMark}\\s+` +
      `[اٱ]?${arabicMark}ل${arabicMark}ل${arabicMark}ه${arabicMark}\\s+` +
      `ع${arabicMark}ل${arabicMark}ي${arabicMark}ه${arabicMark}\\s+` +
      `(?:و${arabicMark}\\s*(?:ع${arabicMark}ل${arabicMark}[ىي]${arabicMark}\\s+)?[آا]${arabicMark}ل${arabicMark}ه${arabicMark}\\s+)?` +
      `و${arabicMark}س${arabicMark}ل${arabicMark}م${arabicMark}(?![\\u0621-\\u063A\\u0641-\\u064A])`,
    "gu",
  );
  s = s.replace(/[\[\(]]PBUH[\]\)]/g, " ﷺ ");
  s = s.replace(/[\[\(]SAW[\]\)]/g, " ﷺ ");
  s = s.replace(/[\[\(]peace be upon him[\]\)]/g, " ﷺ ");
  s = s.replace(/peace be upon him/g, " ﷺ ");
  s = s.replace(/[\[\(]pbuh[\]\)]/g, " ﷺ ");
  s = s.replace(/, peace be upon him, /g, " ﷺ ");
  s = s.replace(/[\[\(]ﷺ[\]\)]/g, " ﷺ ");
  s = s.replace(/صلى الله عليه وسلم/g, " ﷺ ");
  s = s.replace(pbuhArabic, " ﷺ ");
  return s;
}

export function replaceRA(value) {
  if (!value) return value;
  let s = value.replace(
    /(?:\(\s*)?may\s+(?:Allah|God)(?:\s+the\s+Most\s+High)?\s+be\s+pleased\s+with\s+(?:him|her|them(?:\s+(?:all|both))?)(?:\s*\))?/gi,
    " ؓ ",
  );
  const arabicMark = "[\\u0610-\\u061A\\u0640\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]*";
  const marked = letters => [...letters].map(letter => `${letter}${arabicMark}`).join("");
  const pronoun = ["هما", "كما", "هم", "هن", "ها", "كم", "كن", "ه", "ك", "ي", "ا"]
    .map(marked)
    .join("|");
  const raArabic = new RegExp(
    `ر${arabicMark}ض${arabicMark}[ىي]${arabicMark}\\s+` +
      `[اٱ]?${arabicMark}ل${arabicMark}ل${arabicMark}ه${arabicMark}\\s+` +
      `(?:ت${arabicMark}ع${arabicMark}ا${arabicMark}ل${arabicMark}[ىي]${arabicMark}\\s+)?` +
      `ع${arabicMark}ن${arabicMark}(?:${pronoun})(?![\\u0621-\\u063A\\u0641-\\u064A])`,
    "gu",
  );
  return s.replace(raArabic, " ؓ ");
}

export function normalizeArabicHonorifics(value) {
  if (!value) return value;
  return replaceRA(replacePBUH(value)).replace(/-\s*([ؓﷺ])\s*-/gu, " $1 ");
}

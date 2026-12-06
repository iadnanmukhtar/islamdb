import crypto from "crypto";
import axios from "axios";
import MySQL from "mysql";
import createError from "http-errors";
import Utils from "./Utils.js";
import Books from "../../library/services/Books.js";
import HadithRevision from "../../hadith/services/HadithRevision.js";
import translationRecords from "../../hadith/services/translationRecords.js";
import PaymentConfig from "../../account/services/PaymentConfig.js";
import Payments from "../../account/services/Payments.js";
import UserPoints from "../../account/services/UserPoints.js";
import debugModule from "./Debug.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:ContentTranslations');

type Fields = Record<string,string>;
type User = Parameters<typeof Payments.maybeAutoRecharge>[0];
type Language = {code:string; label:string; dir:string};
interface Source {itemType:"hadith"|"tafsir";itemId:string;ref:string;fields:Fields;languages:Record<string,Fields>;sourceLanguage:string;promptContext:Fields;storedTranslations?: {targetLanguage:string;content:Fields}[]}
type Row = Omit<import("mysql2").RowDataPacket,"constructor">;
type Generated = {content:Fields;model:string;sourceUpdated?:boolean;indexed?:boolean}
function sql(value: string | number) {
  return MySQL.escape(value);
}

function normalizeMode(mode: string) {
  mode = Utils.trimToEmpty(mode || 'translate').toLowerCase();
  return mode === 'fix' ? 'fix' : 'translate';
}

function assertEnabled() {
  if (!PaymentConfig.contentTranslationsEnabled())
    throw createError(503, 'Content translation is disabled.');
}

function assertTranslationAccess(user: User | null | undefined) {
  if (PaymentConfig.adminOnlyTranslations() && (!user || user.admin !== true))
    throw createError(403, 'Only admins can translate content.');
}

function assertItemTypeEnabled(itemType: string) {
  itemType = normalizeItemType(itemType);
  if (!PaymentConfig.contentTranslationEnabledForItemType(itemType))
    throw createError(503, itemType === 'tafsir' ? 'Tafsir translation is disabled.' : 'Content translation is disabled.');
  return itemType;
}

function normalizeItemType(value: string) {
  value = Utils.trimToEmpty(value).toLowerCase();
  if (value === 'hadith' || value === 'tafsir')
    return value;
  throw createError(400, 'Invalid content type.');
}

function normalizeLanguage(value: string, options: {allowArabicFix?:boolean} = {}) {
  options = options || {};
  value = Utils.trimToEmpty(value).toLowerCase();
  if (value === 'ar' && options.allowArabicFix === true)
    return { code: 'ar', label: 'Arabic', dir: 'rtl' };
  if (value === 'ar')
    throw createError(400, 'Unsupported language.');
  const language = PaymentConfig.supportedLanguage(value);
  if (!language)
    throw createError(400, 'Unsupported language.');
  return language;
}

function compactText(value: string) {
  return Utils.trimToEmpty(value).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
}

function contentHash(source: unknown) {
  return crypto.createHash('sha256').update(JSON.stringify(source || {})).digest('hex');
}

function translationCacheHash(source: Source) {
  if (source && source.promptContext)
    return contentHash({ fields: source.fields, promptContext: source.promptContext });
  return contentHash(source && source.fields);
}

function wordCount(value: string) {
  value = Utils.trimToEmpty(value)
    .replace(/(?:^|\n)[ \t]*\[\^[^\]\n]+\]:[^\n]*(?:\n[ \t]+[^\n]*)*/g, ' ')
    .replace(/\[\^[^\]\n]+\]/g, ' ')
    .replace(/[`*_>#()[\]{}|~!?,.;:"“”‘’،؛؟]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!value)
    return 0;
  const words = value.match(/[\p{L}\p{M}\p{N}]+(?:[-'][\p{L}\p{M}\p{N}]+)*/gu);
  return words ? words.length : 0;
}

function sourceWordCount(source: Pick<Source,"fields">) {
  return Object.values(source.fields || {}).reduce((sum, value) => sum + wordCount(value), 0);
}

function estimatePoints(source: Pick<Source,"fields">, mode: string) {
  if (PaymentConfig.adminOnlyTranslations())
    return 0;
  const words = sourceWordCount(source);
  if (words < 1)
    return 0;
  const per1000 = PaymentConfig.pointsPer1000Words(mode);
  return Math.max(PaymentConfig.minimumPoints(mode), Math.ceil((words / 1000) * per1000));
}

function freeExistingContent(source: Source, targetLanguage: Language, mode: string) {
  if (mode !== 'translate')
    return null;
  if (targetLanguage.code === 'ar' && source.languages && source.languages.ar && Object.values(source.languages.ar).some(Boolean))
    return source.languages.ar;
  if (targetLanguage.code === 'en' && source.languages && source.languages.en && Object.values(source.languages.en).some(Boolean))
    return source.languages.en;
  return null;
}

function sourceForTask(source: Source, targetLanguage: Language, mode: string) {
  if (mode !== 'fix')
    return source;
  const languageFields = source.languages && source.languages[targetLanguage.code];
  if (!languageFields || !Object.values(languageFields).some(Boolean))
    return source;
  return {
    ...source,
    sourceLanguage: targetLanguage.label,
    fields: languageFields
  };
}

function availableTranslationCodes(row: Row) {
  const entries = parseJsonArray(row && (row.available_translation_languages || row.availableTranslationLanguages));
  const seen = new Set();
  return entries.map(entry => Utils.trimToEmpty(entry && (entry.code || entry.targetLanguage || entry)).toLowerCase()).filter(code => {
    if (!code || code === 'ar' || code === 'en' || seen.has(code))
      return false;
    seen.add(code);
    return true;
  });
}

function parseJsonArray(value: unknown) {
  if (!value)
    return [];
  if (Array.isArray(value))
    return value;
  try {
    const parsed = JSON.parse(Buffer.isBuffer(value) ? value.toString() : `${value}`);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
}


async function availableStoredTranslations(source: Source) {
  if (!source)
    return [];
  if (Array.isArray(source.storedTranslations))
    return source.storedTranslations;
  if (source.itemType !== 'tafsir')
    return [];
  const rows = await runtime.query(`
    SELECT target_language,content_json FROM (
      SELECT target_language,content_json,ROW_NUMBER() OVER (
        PARTITION BY target_language ORDER BY updatedAt DESC,id DESC
      ) rank_in_language FROM user_content_translations
      WHERE item_type='tafsir' AND item_id=${sql(source.itemId)} AND mode='translate'
    ) translations WHERE rank_in_language=1`);
  return rows.map(row => ({ targetLanguage: row.target_language, content: parseJsonObject(row.content_json) }));
}

async function loadHadithSource(itemId: string):Promise<Source> {
  const id = parseInt(itemId, 10);
  if (!Number.isInteger(id) || id <= 0)
    throw createError(400, 'Invalid hadith id.');
  let row;
  try {
    row = await translationRecords.byId(id);
  } catch (err) {
    if (createError.isHttpError(err) && err.status === 404)
      throw createError(404, 'Hadith not found.');
    throw err;
  }
  if (!row)
    throw createError(404, 'Hadith not found.');
  const ar = {
    title: compactText(row.title),
    chain: compactText(row.chain),
    body: compactText(row.body),
    footnote: compactText(row.footnote)
  };
  const en:Fields = {
    title: compactText(row.title_en),
    chain: compactText(row.chain_en),
    body: compactText(row.body_en),
    footnote: compactText(row.footnote_en)
  };
  const fields = Object.fromEntries(Object.entries(ar).map(([key, value]) => [key, value || en[key] || '']));
  const storedTranslations = await storedHadithAvailableTranslations(id, availableTranslationCodes(row));
  return {
    itemType: 'hadith',
    itemId: id.toString(),
    ref: row.ref || `${row.book_alias || 'hadith'}:${row.num || id}`,
    sourceLanguage: Object.values(ar).some(Boolean) ? 'Arabic' : 'English',
    fields,
    promptContext: {
      content_type: 'hadith record',
      book_alias: row.book_alias || '',
      book_title: compactText(row.book_name_en || row.book_shortName_en || row.book_name || row.book_shortName || ''),
      book_title_arabic: compactText(row.book_name || row.book_shortName || ''),
      chapter_title: compactText(row.h1_title_en || row.h2_title_en || row.h3_title_en || ''),
      chapter_title_arabic: compactText(row.h1_title || row.h2_title || row.h3_title || '')
    },
    languages: { ar, en },
    storedTranslations
  };
}

async function storedHadithAvailableTranslations(itemId: number, codes: string[]) {
  try {
    await translationRecords.ensureAvailabilityColumn();
    codes = Array.isArray(codes) ? codes.filter(Boolean) : [];
    if (codes.length < 1) {
      const rows = await runtime.query(`
        SELECT available_translation_languages
        FROM hadiths
        WHERE id=${sql(itemId)}
        LIMIT 1
      `);
      codes = availableTranslationCodes(rows && rows[0]);
    }
    if (codes.length < 1)
      return [];
    const rows = await runtime.query(`
      SELECT target_language, content_json
      FROM (
        SELECT
          target_language,
          content_json,
          ROW_NUMBER() OVER (
            PARTITION BY target_language
            ORDER BY updatedAt DESC, id DESC
          ) AS row_num
        FROM user_content_translations
        WHERE item_type='hadith'
          AND item_id=${sql(itemId)}
          AND mode='translate'
          AND target_language IN (${codes.map(sql).join(',')})
      ) ranked_translations
      WHERE row_num=1
    `);
    return (rows || []).map(row => {
      const code = Utils.trimToEmpty(row && row.target_language).toLowerCase();
      const content = parseJsonObject(row && row.content_json);
      return code && hasAnyContent(content) ? { targetLanguage: code, content } : null;
    }).filter(option=>option!==null);
  } catch (err) {
    debug(`stored hadith availability skipped id=${itemId}: ${err instanceof Error ? err.message : String(err)}`);
    return [];
  }
}

function parseJsonObject(value: unknown):Fields {
  if (!value)
    return {};
  if (typeof value === 'object' && !Buffer.isBuffer(value) && !Array.isArray(value))
    return value as Fields;
  try {
    const parsed = JSON.parse(Buffer.isBuffer(value) ? value.toString() : `${value}`);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_err) {
    return {};
  }
}

async function loadTafsirSource(itemId: string):Promise<Source> {
  const id = parseInt(itemId, 10);
  if (!Number.isInteger(id) || id <= 0)
    throw createError(400, 'Invalid tafsir passage id.');
  const commentaryJoin = await Books.commentaryJoin('bc', 'hc');
  const row = (await runtime.query(`
    SELECT
      bc.alias,
      bc.shortName,
      bc.shortName_en,
      bc.name_en,
      bc.title,
      bc.author_en,
      bc.author,
      bc.lang,
      hc.id,
      hc.surah,
      hc.ayahFrom,
      hc.ayahTo,
      hc.text,
      hc.text_en,
      hc.footnotes,
      hc.footnotes_en
    FROM ${commentaryJoin.from}
    ${commentaryJoin.join}
    WHERE hc.id=${id}
      AND bc.source='local'
      AND bc.hidden=0
      AND ${commentaryJoin.typePredicate}
    LIMIT 1
  `))[0];
  if (!row)
    throw createError(404, 'Tafsir passage not found.');
  const ar = {
    text: compactText(row.text),
    footnotes: compactText(row.footnotes)
  };
  const en:Fields = {
    text: compactText(row.text_en),
    footnotes: compactText(row.footnotes_en)
  };
  const fields = Object.fromEntries(Object.entries(ar).map(([key, value]) => [key, value || en[key] || '']));
  const bookTitle = compactText(row.shortName_en || row.name_en || row.shortName || row.title || row.alias || 'Tafsir');
  const bookTitleArabic = compactText(row.shortName || row.title || '');
  const author = compactText(row.author_en || row.author || '');
  const authorArabic = compactText(row.author || '');
  const ayahFrom = Number(row.ayahFrom);
  const ayahTo = Number(row.ayahTo);
  const passageRange = `${row.surah}:${row.ayahFrom}${ayahTo > ayahFrom ? `-${row.ayahTo}` : ''}`;
  return {
    itemType: 'tafsir',
    itemId: id.toString(),
    ref: `${row.alias || 'tafsir'}:${passageRange}`,
    sourceLanguage: Object.values(ar).some(Boolean) ? 'Arabic' : 'English',
    fields,
    promptContext: {
      content_type: 'tafsir',
      book_alias: row.alias || '',
      book_title: bookTitle,
      book_title_arabic: bookTitleArabic,
      author,
      author_arabic: authorArabic,
      book_language: row.lang || '',
      quran_passage_range: passageRange
    },
    languages: { ar, en }
  };
}

async function loadSource(itemType: string, itemId: string) {
  itemType = normalizeItemType(itemType);
  if (itemType === 'tafsir')
    return loadTafsirSource(itemId);
  return loadHadithSource(itemId);
}

function normalizeModelContent(fields: Fields, result: Fields) {
  result = result && typeof result === 'object' ? result : {};
  const content: Fields = {};
  Object.keys(fields || {}).forEach(key => {
    content[key] = compactText(result[key]);
  });
  return content;
}

function shouldUseHadithRevision(user: User | null | undefined, source: Source, targetLanguage: Language, mode: string) {
  return source
    && source.itemType === 'hadith'
    && targetLanguage
    && targetLanguage.code === 'en'
    && mode === 'translate'
    && user;
}

function hadithRevisionContent(result: Awaited<ReturnType<typeof HadithRevision.reviseHadithById>>) {
  const item = result && result.item || {};
  return {
    title: compactText(item.title_en),
    chain: compactText(item.chain_en),
    body: compactText(item.body_en),
    footnote: compactText(item.footnote_en)
  };
}

async function indexContentTranslation(source:Source, language:Language, content:Fields, mode:string) {
  if (normalizeMode(mode) !== "translate" || !language.code || language.code === "ar") return false;
  const fields = source.itemType === "hadith" ? ["title","chain","body","footnote"] : ["text","footnotes"];
  if (!fields.some(key => compactText(content[key]))) return false;
  const id = Number(source.itemId);
  if (!Number.isSafeInteger(id) || id < 1) return false;
  if (source.itemType === "hadith") await translationRecords.refreshAvailability(id);
  const {refreshTranslationSearch} = await import("../../search/translationSearch.js");
  return refreshTranslationSearch(source.itemType,id);
}

function hasAnyContent(content: Fields) {
  return Boolean(content && typeof content === 'object' && Object.values(content).some(Boolean));
}

function translationOption(code: string, content: Fields, source: string) {
  code = Utils.trimToEmpty(code).toLowerCase();
  if (!code || code === 'ar' || !hasAnyContent(content))
    return null;
  const language = PaymentConfig.supportedLanguage(code);
  if (!language)
    return null;
  return {
    code: language.code,
    label: language.label,
    dir: language.dir,
    source: source || 'translation',
    content
  };
}

async function requestHadithRevision(source: Source, user: User) {
  debug(`hadith revision translation start type=${source.itemType} id=${source.itemId} lang=en`);
  const result = await HadithRevision.reviseHadithById(source.itemId, {
    userId: user.uid,
    awaitMaintenance: true,
    throwOnMaintenanceError: true,
    skipArabicRevisionIfCurrent: true,
    source: 'content_translation'
  });
  await Books.touchBookContentLastmodById(result.item.book_id);
  debug(`hadith revision translation done type=${source.itemType} id=${source.itemId} lang=en skipArabicRevision=${result.arabicRevisionSkipped === true}`);
  return {
    model: result.arabicRevisionSkipped === true ? 'hadith-revision-translation' : 'hadith-revision',
    content: hadithRevisionContent(result),
    sourceUpdated: true,
    indexed: true
  };
}

function checkoutExpected(source: Source, targetLanguage: Language, mode: string) {
  return {
    itemType: source.itemType,
    itemId: source.itemId,
    targetLanguage: targetLanguage.code,
    mode
  };
}

async function cancelCheckoutSilently(user: User, checkoutSessionId: string, expected: ReturnType<typeof checkoutExpected>, reason: string) {
  checkoutSessionId = Utils.trimToEmpty(checkoutSessionId);
  if (!checkoutSessionId)
    return;
  try {
    await Payments.cancelContentTranslationCheckout(user, checkoutSessionId, expected);
  } catch (err) {
    debug.error(`content translation checkout cancel failed reason=${reason || 'unknown'} session=${checkoutSessionId}: ${err instanceof Error ? err.stack : String(err)}`);
  }
}

function responseSchema(fields: Fields) {
  const properties: Record<string,{type:string}> = {};
  const required: string[] = [];
  Object.keys(fields || {}).forEach(key => {
    properties[key] = { type: 'string' };
    required.push(key);
  });
  return {
    type: 'json_schema',
    json_schema: {
      name: 'content_translation',
      strict: true,
      schema: {
        type: 'object',
        additionalProperties: false,
        properties,
        required
      }
    }
  };
}

function translationModelOptions() {
  const settings = runtime.settings || {};
  const options = [];
  if (settings.openAI && Utils.isTruthy(settings.openAI.key) && Utils.isTruthy(settings.openAI.model)) {
    options.push({
      id: 'openai',
      label: 'OpenAI',
      provider: 'openai',
      model: Utils.trimToEmpty(settings.openAI.model)
    });
  }
  if (settings.deepSeek && Utils.isTruthy(settings.deepSeek.key) && Utils.isTruthy(settings.deepSeek.model)) {
    options.push({
      id: 'deepseek',
      label: 'DeepSeek',
      provider: 'deepseek',
      model: Utils.trimToEmpty(settings.deepSeek.model)
    });
  }
  return options;
}

function selectedTranslationModel(targetLanguage: Language) {
  const contentSettings = runtime.settings?.payments?.content || {};
  const languageCode = Utils.trimToEmpty(targetLanguage.code).toLowerCase();
  const configured = Utils.trimToEmpty(
    languageCode === 'en' && contentSettings.englishTranslationModel
      ? contentSettings.englishTranslationModel
      : contentSettings.translationModel || 'openai'
  ).toLowerCase();
  const selected = translationModelOptions().find(option => option.id === configured);
  if (selected)
    return selected;
  throw new Error(`Configured translation model is unavailable: ${configured}`);
}

function translationProviderRequest(modelOption: ReturnType<typeof translationModelOptions>[number], fields: Fields) {
  if (modelOption.provider === 'deepseek') {
    return {
      url: 'https://api.deepseek.com/chat/completions',
      key: runtime.settings.deepSeek.key,
      responseFormat: { type: 'json_object' },
      requestOptions: {
        thinking: { type: 'disabled' },
        reasoning_effort: 'none'
      }
    };
  }
  return {
    url: 'https://api.openai.com/v1/chat/completions',
    key: runtime.settings.openAI.key,
    responseFormat: responseSchema(fields)
  };
}

function buildMessages(source: Source, targetLanguage: Language, mode: string) {
  const task = mode === 'fix'
    ? `Correct obvious typos, spacing, punctuation, and formatting in this ${source.sourceLanguage} content without changing meaning.`
    : `Translate this ${source.sourceLanguage} content into ${targetLanguage.label}.`;
  const chainInstruction = source.itemType === 'hadith'
    ? 'For any hadith sanad/isnad field named "chain" or "chain_en", extract only narrator names and separate them with the ">" sign. Do not translate the chain literally. Do not output narration verbs, attribution phrases, or connectors such as "narrated to us", "reported to us", "informed us", "from", "on the authority of", "he said", or equivalents in the target language. The chain field output must contain only narrator names and ">" separators; if there is one narrator, output only that narrator name.'
    : '';
  const payload:Record<string,unknown> = {
    task,
    content_type: source.itemType,
    reference: source.ref
  };
  if (source.promptContext)
    payload.context = source.promptContext;
  payload.target_language = targetLanguage.label;
  payload.fields = source.fields;
  return [
    {
      role: 'system',
      content:
`Treat the source as classical Islamic literature and translate according to its genre, book, author, chapter, and passage context.
The content type is ${source.itemType === 'hadith' ? 'a hadith record with title, isnad, matn, and possible footnote fields' : 'a tafsir passage commenting on the specified Quran range'}.
Return only strict JSON with the same field names as the input.
Preserve meaning, names, citations, hadith honorifics, Quran references, markdown, and paragraph breaks.
Use the provided book and passage context only to disambiguate technical terminology, names, pronouns, and the scope of headings or commentary.
In translated or transliterated personal names, render ibn/bin as "b." and bint as "bt.".
Do not translate, summarize, or output the context unless that information appears in an input field.
${chainInstruction}
Do not summarize, explain, add commentary, or include fields that were not requested.
If an input field is empty, return an empty string for that field.`
    },
    {
      role: 'user',
      content: JSON.stringify(payload, null, 2)
    }
  ];
}

async function requestModel(source: Source, targetLanguage: Language, mode: string) {
  const modelOption = selectedTranslationModel(targetLanguage);
  const model = modelOption.model;
  const provider = translationProviderRequest(modelOption, source.fields);
  const data = {
    model,
    messages: buildMessages(source, targetLanguage, mode),
    response_format: provider.responseFormat,
    ...(provider.requestOptions || {})
  };
  const t0 = Date.now();
  let response;
  try {
    debug(`content translation start mode=${mode} type=${source.itemType} id=${source.itemId} lang=${targetLanguage.code} provider=${modelOption.provider} model=${model}`);
    response = await axios.post(provider.url, data, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${provider.key}`
      }
    });
    const elapsedMs = Date.now() - t0;
    debug(`content translation done mode=${mode} type=${source.itemType} id=${source.itemId} lang=${targetLanguage.code} elapsedMs=${elapsedMs}`);
    debug.slow(`${modelOption.label} content translation`, elapsedMs, `mode=${mode} type=${source.itemType} id=${source.itemId} lang=${targetLanguage.code}`);
  } catch (err) {
    debug.error(`content translation failed mode=${mode} type=${source.itemType} id=${source.itemId} lang=${targetLanguage.code} status=${axios.isAxiosError(err) ? err.response?.status : 'n/a'}: ${String(err)}`);
    if (axios.isAxiosError(err) && err.response) {
      const status = Number(err.response.status || 0);
      const message = Utils.trimToEmpty(err.response.data && (err.response.data.error && err.response.data.error.message || err.response.data.message) || err.response.statusText || err.message);
      throw createError(status >= 500 ? 502 : (status || 502), `${modelOption.label} translation failed: ${message || 'upstream request failed'}`);
    }
    throw createError(503, `${modelOption.label} translation failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  const text = Utils.trimToEmpty(response.data?.choices?.[0]?.message?.content);
  if (!text)
    throw createError(502, `${modelOption.label} translation returned an empty response.`);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    debug.error(`content translation parse failed mode=${mode} type=${source.itemType} id=${source.itemId} lang=${targetLanguage.code} model=${model} responseLength=${text.length}: ${err instanceof Error ? err.stack : String(err)}`);
    throw createError(502, `${modelOption.label} translation returned an invalid response.`);
  }
  return {
    model,
    content: normalizeModelContent(source.fields, parsed)
  };
}

async function available(itemType: string, itemId: string) {
  assertEnabled();
  itemType = assertItemTypeEnabled(itemType);
  await PaymentConfig.loadLanguages();
  const source = await loadSource(itemType, itemId);
  const sourceHash = translationCacheHash(source);
  const translations: NonNullable<ReturnType<typeof translationOption>>[] = [];
  const seen = new Set();
  const add = (option:ReturnType<typeof translationOption>) => {
    if (!option || seen.has(option.code))
      return;
    seen.add(option.code);
    translations.push(option);
  };
  add(translationOption('en', source.languages && source.languages.en, 'source'));
  const indexed = await availableStoredTranslations(source);
  indexed.forEach(row => {
    add(translationOption(row.targetLanguage, row.content, 'translation'));
  });
  return {
    itemType: source.itemType,
    itemId: source.itemId,
    reference: source.ref,
    sourceHash,
    translations
  };
}

async function estimate(user:User|null|undefined, itemType:string, itemId:string, languageCode:string, mode:string) {
  assertEnabled();
  assertTranslationAccess(user);
  itemType = assertItemTypeEnabled(itemType);
  await UserPoints.ensureTables();
  await PaymentConfig.loadLanguages();
  mode = normalizeMode(mode);
  const targetLanguage = normalizeLanguage(languageCode, { allowArabicFix: mode === 'fix' });
  const source = await loadSource(itemType, itemId);
  const taskSource = sourceForTask(source, targetLanguage, mode);
  const useHadithRevision = shouldUseHadithRevision(user, source, targetLanguage, mode);
  const existingFree = useHadithRevision ? null : freeExistingContent(source, targetLanguage, mode);
  const hash = translationCacheHash(taskSource);
  const cached = existingFree || useHadithRevision ? null : await UserPoints.contentTranslation(user, source.itemType, source.itemId, targetLanguage.code, mode, hash);
  return {
    itemType: source.itemType,
    itemId: source.itemId,
    reference: source.ref,
    targetLanguage,
    mode,
    sourceHash: hash,
    points: existingFree || cached ? 0 : estimatePoints(taskSource, mode),
    wordCount: sourceWordCount(taskSource),
    cached: Boolean(existingFree || cached),
    balance: user ? await UserPoints.balance(user) : null
  };
}

async function translate(account:User, itemType:string, itemId:string, languageCode:string, mode:string, options:{checkoutSessionId?:string}) {
  assertEnabled();
  itemType = assertItemTypeEnabled(itemType);
  assertTranslationAccess(account);
  options = options || {};
  const user = Object.assign(await UserPoints.ensureUser(account), { admin: account.admin === true });
  await PaymentConfig.loadLanguages();
  mode = normalizeMode(mode);
  const targetLanguage = normalizeLanguage(languageCode, { allowArabicFix: mode === 'fix' });
  const source = await loadSource(itemType, itemId);
  const taskSource = sourceForTask(source, targetLanguage, mode);
  const hash = translationCacheHash(taskSource);
  const useHadithRevision = shouldUseHadithRevision(user, source, targetLanguage, mode);
  const existingFree = useHadithRevision ? null : freeExistingContent(source, targetLanguage, mode);
  const checkoutSessionId = PaymentConfig.adminOnlyTranslations() ? '' : Utils.trimToEmpty(options.checkoutSessionId);
  const expectedCheckout = checkoutExpected(source, targetLanguage, mode);
  if (existingFree) {
    await cancelCheckoutSilently(user, checkoutSessionId, expectedCheckout, 'existing-free');
    return {
      content: existingFree,
      points: 0,
      balance: await UserPoints.balance(user),
      cached: true,
      free: true,
      targetLanguage,
      reference: source.ref
    };
  }
  const cached = useHadithRevision ? null : await UserPoints.contentTranslation(user, source.itemType, source.itemId, targetLanguage.code, mode, hash);
  if (cached) {
    await cancelCheckoutSilently(user, checkoutSessionId, expectedCheckout, 'cached');
    const indexed = await indexContentTranslation(source, targetLanguage, cached.content, mode);
    return {
      content: cached.content,
      points: 0,
      balance: await UserPoints.balance(user),
      cached: true,
      indexed,
      targetLanguage,
      reference: source.ref
    };
  }
  const points = estimatePoints(taskSource, mode);
  const debitReference = `translation:${user.uid}:${source.itemType}:${source.itemId}:${targetLanguage.code}:${mode}:${hash}`;
  const metadata = {
    itemType: source.itemType,
    itemId: source.itemId,
    targetLanguage: targetLanguage.code,
    mode,
    ref: source.ref
  };
  let shouldCaptureCheckout = false;
  if (points > 0) {
    const currentBalance = await UserPoints.balance(user);
    if (checkoutSessionId) {
      const authorization = await Payments.validateContentTranslationCheckout(user, checkoutSessionId, expectedCheckout);
      if (currentBalance + Number(authorization.points || 0) < points) {
        await cancelCheckoutSilently(user, checkoutSessionId, expectedCheckout, 'insufficient-authorized-points');
        throw createError(402, 'Not enough points. Choose a point package that covers this translation.');
      }
      shouldCaptureCheckout = true;
    } else if (currentBalance < points) {
      throw createError(402, 'Not enough points. Buy more points from My Settings.');
    }
  } else {
    await cancelCheckoutSilently(user, checkoutSessionId, expectedCheckout, 'zero-point-translation');
  }
  let generated:Generated;
  try {
    generated = useHadithRevision ? await requestHadithRevision(source, user) : await requestModel(taskSource, targetLanguage, mode);
  } catch (err) {
    await cancelCheckoutSilently(user, checkoutSessionId, expectedCheckout, 'translation-error');
    throw err;
  }
  let payment = null;
  if (shouldCaptureCheckout)
    payment = await Payments.captureContentTranslationCheckout(user, checkoutSessionId, expectedCheckout);
  const saved = await UserPoints.debitAndSaveContentTranslation(user, source.itemType, source.itemId, targetLanguage.code, mode, hash, generated.content, generated.model, points, 'content_translation', 'content_translation', debitReference, metadata);
  const indexed = generated.indexed === true || await indexContentTranslation(source, targetLanguage, generated.content, mode);
  return {
    content: generated.content,
    points,
    balance: saved.debit.balance,
    cached: false,
    payment,
    sourceUpdated: generated.sourceUpdated === true,
    indexed,
    targetLanguage,
    reference: source.ref
  };
}

export default { available, estimate, translate };

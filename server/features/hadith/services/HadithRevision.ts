import axios from "axios";
import crypto from "crypto";
import createError from "http-errors";
import mysql from "mysql";
import Utils from "../../reader/services/Utils.js";
import debugModule from "../../reader/services/Debug.js";

import { checkRevisionMarkup, revisionRules } from "../../../../skills/islamdb-revise-hadith/references/revision.js";
import translationRecords from "./translationRecords.js";
import runtime from "../../../runtime.js";

const debug = debugModule('hadithdb:HadithRevision');

type Report = NonNullable<Awaited<ReturnType<typeof translationRecords.byId>>>;
interface Options {
  userId?: string; model?: string; provider?: string; source?: string; baseUrl?: string; reasoning_effort?: string;
  retryAttempts?: number; retryDelayMs?: number; timeout?: number; contextLength?: number; maxTokens?: number;
  forceArabicRevision?: boolean; skipArabicRevision?: boolean; skipArabicRevisionIfCurrent?: boolean;
  awaitMaintenance?: boolean; throwOnMaintenanceError?: boolean;
}
interface Revision {chain:string;body:string;footnote:string;chain_en:string;body_en:string;footnote_en:string;title_en:string}


const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670]/g;
const MIN_DIACRITICS_TO_VALIDATE = 10;
const MIN_DIACRITIC_PRESERVATION_RATIO = 0.9;
const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434';
const DEFAULT_OLLAMA_MODEL = 'qwen3.5:4b';
const DEFAULT_OLLAMA_CONTEXT_LENGTH = 8192;
const DEFAULT_OLLAMA_MAX_TOKENS = 4096;
const DEFAULT_OPENAI_REVISION_ATTEMPTS = 3;
const DEFAULT_OPENAI_REVISION_RETRY_DELAY_MS = 1000;
const ARABIC_REVISION_STATE_TABLE = 'hadith_arabic_revision_state';

let ensureArabicRevisionStatePromise: Promise<unknown> | null = null;

async function reviseHadithById(hadithId: unknown, options: Options = {}) {
	options = options || {};
	var item = await translationRecords.byId(hadithId);
	if (!item)
		throw new Error(`Hadith not found: ${hadithId}`);
	if (options.forceArabicRevision === true)
		options = Object.assign({}, options, { skipArabicRevision: false, skipArabicRevisionIfCurrent: false });
	else if (options.skipArabicRevisionIfCurrent === true && await isArabicRevisionCurrent(item))
		options = Object.assign({}, options, { skipArabicRevision: true });
	return reviseHadith(item, options);
}

async function reviseHadith(item: Report, options: Options = {}) {
	options = options || {};
	var needsTitle = shouldRegenerateTitle(item.title_en);
	var result = await requestRevision(item, needsTitle, options);
	var skipArabicRevision = shouldSkipArabicRevision(options);

	var chain = normalizeArabic(skipArabicRevision ? item.chain : result.chain);
	var body = normalizeArabic(skipArabicRevision ? item.body : result.body);
	var footnote = normalizeArabic(skipArabicRevision ? item.footnote : result.footnote);
	var chain_en = Utils.isTruthy(chain) ? normalizeChainEnglish(result.chain_en) : '';
	var body_en = normalizeHadithEnglish(result.body_en, true);
	var footnote_en = Utils.isTruthy(footnote) ? normalizeHadithEnglish(result.footnote_en, true) : '';
	var title_en = needsTitle ? normalizeHadithEnglish(result.title_en, false) : '';

	var missingFields = [];
	if (Utils.isTruthy(item.chain) && Utils.isFalsey(chain))
		missingFields.push('chain');
	if (Utils.isFalsey(body))
		missingFields.push('body');
	if (Utils.isFalsey(body_en))
		missingFields.push('body_en');
	if (missingFields.length) {
		debug.error(`revision model returned incomplete data ref=${item.ref} missing=${missingFields.join(',')}:\n${JSON.stringify(result, null, 2)}`);
		throw new Error(`Model returned incomplete data for ${item.ref}: ${missingFields.join(', ')}`);
	}
	if (Utils.isTruthy(footnote) && Utils.isFalsey(footnote_en))
		throw new Error(`Model returned incomplete footnote translation for ${item.ref}:\n${JSON.stringify(result, null, 2)}`);
	if (Utils.isTruthy(chain))
		assertChainEnglishNarratorList(item, chain_en);
	if (!skipArabicRevision)
		assertArabicDiacriticsPreserved(item, chain, body, footnote);

	if (options.source === 'admin_revise')
		checkRevisionMarkup([body, body_en, footnote, footnote_en]);

	var updates = [];
	if (!skipArabicRevision) {
		updates.push(`chain=${sqlValue(chain)}`);
		updates.push(`body=${sqlValue(body)}`);
		updates.push(`footnote=${sqlValue(footnote)}`);
	}
	updates.push(
		`chain_en=${sqlValue(chain_en)}`,
		`body_en=${sqlValue(body_en)}`,
		`footnote_en=${sqlValue(footnote_en)}`,
		`temp_trans=1`,
		`lastfixed=CURRENT_TIMESTAMP()`
	);

	if (options.userId)
		updates.push(`lastmod_user=${sqlValue(options.userId)}`);
	if (needsTitle && Utils.isTruthy(title_en))
		updates.push(`title_en=${sqlValue(title_en)}`);

	await runtime.query(`UPDATE hadiths SET ${updates.join(', ')} WHERE id=${item.hId}`);

	// The UPDATE has committed. Return those exact fields without making success
	// depend on another view read or revision-history/cache/index maintenance.
	var refreshed = Object.assign({}, item, {
		chain: skipArabicRevision ? item.chain : chain,
		body: skipArabicRevision ? item.body : body,
		footnote: skipArabicRevision ? item.footnote : footnote,
		chain_en, body_en, footnote_en, temp_trans: 1,
		title_en: needsTitle && Utils.isTruthy(title_en) ? title_en : item.title_en
	});
	var maintenance = (async () => {
		if (!skipArabicRevision)
			await safeBackground(`recording Arabic revision for ${item.ref}`, () => markArabicRevision(refreshed, options), options);
		await safeBackground(`flushing cache for ${refreshed.ref}`, () => Utils.flushCacheContaining(`${refreshed.book_alias}:${refreshed.num}`));
	})();
	if (options.awaitMaintenance === true)
		await maintenance;
	else
		maintenance.catch(err => debug.error(`post-save revision maintenance for ${item.ref}: ${err.message}`));

	return {
		item: refreshed,
		changed: {
			chain: chain,
			body: body,
			footnote: footnote,
			chain_en: chain_en,
			body_en: body_en,
			footnote_en: footnote_en,
			title_en: needsTitle ? title_en : item.title_en
		},
		maintenance: options.awaitMaintenance === true ? { completed: true } : { completed: false },
		arabicRevisionSkipped: skipArabicRevision
	};
}

async function safeBackground(label: string, fn: () => Promise<unknown>, options: Options = {}) {
	options = options || {};
	try {
		await fn();
	} catch (err) {
		debug.error(`${label}: ${String(err)}\n${err instanceof Error ? err.stack : String(err)}`);
		if (options.throwOnMaintenanceError === true)
			throw err;
	}
}

async function requestRevision(item: Report, needsTitle: boolean, options: Options = {}) {
	options = options || {};
	if (revisionProvider(options) === 'ollama')
		return requestOllamaRevision(item, needsTitle, options);
	return requestOpenAIRevision(item, needsTitle, options);
}

async function requestOpenAIRevision(item: Report, needsTitle: boolean, options: Options = {}) {
	options = options || {};
	var data = buildRevisionRequestData(item, needsTitle, Object.assign({}, options, {
		model: options.model || Utils.getOpenAIModel(undefined)
	}));

	let res;
	const attempts = positiveInteger(options.retryAttempts, DEFAULT_OPENAI_REVISION_ATTEMPTS);
	const retryDelayMs = nonnegativeInteger(options.retryDelayMs, DEFAULT_OPENAI_REVISION_RETRY_DELAY_MS);
	for (let attempt = 1; attempt <= attempts; attempt++) {
		const t0 = Date.now();
		try {
			debug(`revision OpenAI chat start model=${data.model} ref=${item.ref} attempt=${attempt}/${attempts}`);
			res = await axios.post('https://api.openai.com/v1/chat/completions', data, {
				headers: {
					'Content-Type': 'application/json',
					'Authorization': `Bearer ${runtime.settings.openAI.key}`
				}
			});
			const elapsedMs = Date.now() - t0;
			debug(`revision OpenAI chat done model=${data.model} ref=${item.ref} elapsedMs=${elapsedMs} attempt=${attempt}/${attempts}`);
			debug.slow('OpenAI hadith revision', elapsedMs, `model=${data.model} ref=${item.ref}`);
			break;
		} catch (err) {
			const response = axios.isAxiosError(err) ? err.response : undefined;
			const status = Number(response?.status || 0);
			const retryable = isRetryableRevisionProviderError(err);
			const failureSummary = `revision OpenAI chat failed model=${data.model} ref=${item.ref} elapsedMs=${Date.now() - t0} attempt=${attempt}/${attempts} status=${status || 'n/a'}: ${response?.statusText || String(err)}`;
			if (!retryable || attempt === attempts) {
				debug.error(`${failureSummary}\n${err instanceof Error ? err.stack : String(err)}`);
				throw normalizedOpenAIRevisionError(err);
			}
			debug(`${failureSummary}; retrying`);
			await wait(retryDelayMs * attempt);
		}
	}

	var content = Utils.trimToEmpty(res?.data.choices?.[0]?.message?.content);
	if (Utils.isFalsey(content))
		throw new Error('Empty OpenAI response');

	return parseJson(content);
}

function isRetryableRevisionProviderError(err: unknown) {
	if (!axios.isAxiosError(err) || !err.response)
		return true;
	return [429, 500, 502, 503, 504].includes(Number(err.response.status));
}

function normalizedOpenAIRevisionError(err: unknown) {
	const upstream = axios.isAxiosError(err) ? err.response : undefined;
	const upstreamStatus = Number(upstream?.status || 0);
	const upstreamMessage = Utils.trimToEmpty(
		upstream?.data?.error?.message
		|| upstream?.data?.message
		|| upstream?.statusText
		|| (err instanceof Error ? err.message : String(err))
	);
	const status = upstreamStatus === 429 ? 429 : 502;
	const message = upstreamStatus === 429
		? 'The AI revision service is busy. Please wait and try again.'
		: `The AI revision service is temporarily unavailable${upstreamMessage ? `: ${upstreamMessage}` : '.'}`;
	return createError(status, message);
}

function positiveInteger(value: number | undefined, fallback: number) {
	value = Number(value);
	return Number.isInteger(value) && value > 0 ? value : fallback;
}

function nonnegativeInteger(value: number | undefined, fallback: number) {
	value = Number(value);
	return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function wait(milliseconds: number) {
	return milliseconds > 0 ? new Promise(resolve => setTimeout(resolve, milliseconds)) : Promise.resolve();
}

async function requestOllamaRevision(item: Report, needsTitle: boolean, options: Options = {}) {
	options = options || {};
	var model = options.model || process.env.OLLAMA_HADITH_REVISION_MODEL || process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL;
	var baseUrl = trimTrailingSlash(options.baseUrl || process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL);
	var timeout = options.timeout || Number(process.env.OLLAMA_TIMEOUT_MS) || 300000;
	var contextLength = options.contextLength || Number(process.env.OLLAMA_CONTEXT_LENGTH) || DEFAULT_OLLAMA_CONTEXT_LENGTH;
	var maxTokens = options.maxTokens || Number(process.env.OLLAMA_NUM_PREDICT) || DEFAULT_OLLAMA_MAX_TOKENS;
	var data = {
		model: model,
		messages: buildRevisionMessages(item, needsTitle, Object.assign({}, options, { model: model })),
		format: ollamaRevisionSchema(item, needsTitle),
		stream: false,
		think: false,
		options: {
			num_ctx: contextLength,
			num_predict: maxTokens
		}
	};

	const t0 = Date.now();
	let res;
	try {
		debug(`revision Ollama chat start model=${model} ref=${item.ref} contextLength=${contextLength} maxTokens=${maxTokens} think=false`);
		res = await axios.post(`${baseUrl}/api/chat`, data, { timeout: timeout });
		const elapsedMs = Date.now() - t0;
		debug(`revision Ollama chat done model=${model} ref=${item.ref} elapsedMs=${elapsedMs}`);
		debug.slow('Ollama hadith revision', elapsedMs, `model=${model} ref=${item.ref}`);

		var content = Utils.trimToEmpty(res.data?.message?.content);
		if (Utils.isFalsey(content))
			throw new Error('Empty Ollama response');

		return parseJson(content);
	} catch (err) {
		const response = axios.isAxiosError(err) ? err.response : undefined;
		debug.error(`revision Ollama chat failed model=${model} ref=${item.ref} elapsedMs=${Date.now() - t0} status=${response?.status || 'n/a'}: ${response?.statusText || String(err)}\n${err instanceof Error ? err.stack : String(err)}`);
		debug.error(`revision Ollama prompt model=${model} ref=${item.ref}:\n${JSON.stringify(data.messages, null, 2)}`);
		throw err;
	}
}

function revisionProvider(options: Options = {}) {
	options = options || {};
	var provider = Utils.trimToEmpty(options.provider || process.env.HADITH_REVISION_PROVIDER || '');
	return provider.toLowerCase() === 'ollama' ? 'ollama' : 'openai';
}

function buildRevisionRequestData(item: Report, needsTitle: boolean, options: Options = {}) {
	options = options || {};
	return {
		model: options.model || Utils.getOpenAIModel(undefined),
		reasoning_effort: options.reasoning_effort || 'medium',
		messages: buildRevisionMessages(item, needsTitle, options),
		response_format: revisionResponseFormat()
	};
}

export function buildRevisionMessages(item: Report, needsTitle = shouldRegenerateTitle(item.title_en), options: Options = {}) {
	options = options || {};
	var skipArabicRevision = shouldSkipArabicRevision(options);
	var skipArabicInstruction = skipArabicRevision
		? 'The Arabic chain, body, and footnote have already been revised. Return chain exactly as arabic_chain, body exactly as arabic_body, and footnote exactly as arabic_footnote. Do not correct, re-segment, reformat, punctuate, or otherwise change Arabic source fields in this request. Ignore any later Arabic correction, footnote separation, or formatting instruction if it conflicts with this.'
		: '';
	return [
			{
				role: 'system',
				content:
`You are correcting and translating a hadith record from classical Islamic hadith literature.
Use the supplied collection and chapter context to disambiguate names, technical hadith terminology, legal wording, and the scope of the title without adding interpretation.
Return only strict JSON matching the schema.
Preserve the Arabic source text exactly except for moving boundary text between the chain and the body when needed, and moving scholar/editor notes from body into footnote when needed.
Preserve all Arabic tashkīl/ḥarakāt exactly as they appear in the source text. Never strip, simplify, or regenerate diacritics.
Do not invent, omit, summarize, or paraphrase Arabic source text.
The chain is the isnad and the body is the matn.
Some records have no separate chain field but contain an opening isnad in arabic_body. If arabic_chain is empty and the body begins with a clearly identifiable isnad, move that existing Arabic text into chain and transliterate its narrator names in chain_en. Preserve every word and diacritic across the fields.
If the report contains no identifiable isnad, return an empty string for chain and chain_en. Never invent a chain or move matn into chain just to make chain non-empty.
If the chain contains an opening part of the matn, move that Arabic text to the start of the body.
If the body begins with trailing isnad text, move that Arabic text back into the chain.
Linkage phrases such as "عن", "قال", "سمعت", "أخبرني", and similar narrator connectors belong to the chain.
The body begins when the report content itself starts, such as an action, ruling, description, supplication, or quoted saying.
Do not leave report-introduction phrases about the Prophet ﷺ speaking inside the chain. Phrases such as "أن رسول الله ﷺ قال", "أن النبي ﷺ قال", "قال رسول الله ﷺ", "قال النبي ﷺ", and similar variants belong to the body, including attached continuations such as "لها" or "له".
If the split is not clearly wrong, keep the Arabic fields unchanged.
${skipArabicInstruction}
Move hadith scholar/editor notes, grading remarks, source notes, variant notes, or explanatory comments that are not part of the narrated report out of the Arabic body and into footnote.
Examples of scholar/editor notes include statements introduced by a collector, editor, or hadith scholar after the report, such as "قال أبو عيسى", "قال البزار", "قال الشيخ", "قلت", "هذا حديث", "إسناده", "تفرد به", "وفي الباب", or similar grading/source/commentary remarks.
Do not move the Prophet's statement, Companion report, legal ruling, event description, supplication, or other matn content into footnote.
If arabic_footnote already has content, preserve it in footnote and append any newly separated scholar/editor notes as additional Markdown paragraphs.
If there is no Arabic footnote content and no scholar/editor note to separate, return an empty string for footnote and footnote_en.
For the corrected Arabic body, add appropriate Arabic punctuation where needed.
Format the corrected Arabic body as Markdown paragraphs separated by a blank line.
Keep Arabic paragraphs long. Split them primarily at changes of scene, speaker, event, ruling, supplication, or distinct concept.
Do not split Arabic into short sentence-by-sentence paragraphs.
Surround only statements spoken by the Prophet ﷺ in the body with guillemets inside Markdown italics, using a single asterisk on each side, like *«...»*.
Surround Qur'anic verses and identifiable Qur'anic phrases in the body with Qur'anic verse marks, like ﴿...﴾.
Do not italicize statements by Companions, narrators, scholars, or any other speakers, narration about the Prophet ﷺ, or Qur'anic quotations. Remove existing italics from such text when revising it. Determine italics by who spoke the words, not merely by their inclusion in a hadith report, and end the italic span when the speaker changes.
Add a missing Qur'an reference when an explicit quotation or unmistakable phrase can be identified confidently; never guess. Convert every plain-text Qur'an reference to a Markdown link such as ([آل عمران ٣:٢٩](https://quran.islamunlocked.com/quran:3:29)). Use the correct Arabic surah name and Arabic-Indic digits in the label, and ASCII digits in the URL.
Convert every identifiable plain-text hadith citation to a Markdown link such as ([مسلم ٢٩٨٥](https://hadithunlocked.com/muslim:2985)). Use the canonical Hadith Unlocked collection alias and ASCII reference in the URL. Do not manufacture a citation when the collection and number cannot be established confidently.
For chain_en, extract only the narrator names from the corrected chain and transliterate those names using ALA-LC.
Use "b." for bin or ibn meaning son of, and "bt." for bint meaning daughter of.
Separate each narrator with the ">" sign.
Do not translate the chain literally. Do not output narration verbs, attribution phrases, or connectors such as "narrated to us", "reported to us", "informed us", "from", "on the authority of", "he said", or equivalents.
The only text allowed in chain_en is narrator names and ">" separators. If the chain has one narrator, output only that narrator name.
Use "ʿ" for ع and "ʾ" for ء in the ALA-LC transliteration.
Transliterate عبد الله as "ʿAbdullāh" and عبيد الله as "ʿUbaydullāh".
For body_en, translate only the corrected body into clear English.
Format body_en as Markdown paragraphs separated by a blank line, mirroring the Arabic paragraph structure where practical.
Keep English paragraphs long. Split them primarily at changes of scene, speaker, event, ruling, supplication, or distinct concept.
Do not split English into short sentence-by-sentence paragraphs.
For footnote, return the corrected Arabic footnote content only, including existing Arabic footnote content and separated scholar/editor notes.
Format footnote as Markdown paragraphs separated by a blank line.
For footnote_en, translate only footnote into clear English. If footnote is empty, return an empty string.
When translating footnote_en, use only the corrected Arabic body as context for meaning, pronouns, references, and terminology.
Format footnote_en as Markdown paragraphs separated by a blank line, mirroring the Arabic footnote paragraph structure where practical.
Do not use ALA-LC in the English translation.
Use the simplest common English transliteration for Arabic names and nouns without fancy extended characters and without long-vowel doubling or macrons: use a instead of ā, i instead of ī, and u instead of ū.
In personal names in every English output field, render ibn/bin as "b." and bint as "bt.".
When an Arabic word is transliterated in the hadith translation, transliterate ة as "h" rather than "t" or other endings.
Transliterate عبد الله as "Abdullah" and عبيد الله as "Ubaydullah" in the hadith translation.
Surround only translated statements spoken by the Prophet ﷺ with standard English double quotation marks inside Markdown italics, using a single asterisk on each side, like *"..."*.
Use standard English double quotation marks without italics for statements by other speakers, like "...". Do not italicize narration about the Prophet ﷺ. Remove existing italics from non-Prophetic speech when revising it, and end the italic span when the speaker changes.
Surround translated Qur'anic verses and identifiable Qur'anic phrases with standard English double quotation marks without italics, like "...".
Do not use Arabic guillemets «...» or Qur'anic verse marks ﴿...﴾ in English output.
Add a missing Qur'an reference when an explicit quotation or unmistakable phrase can be identified confidently; never guess. Convert every plain-text Qur'an reference to a Markdown link such as ([Āl ʿImrān 3:29](https://quran.islamunlocked.com/quran:3:29)). Use the correct transliterated surah name in the label and ASCII digits in the URL.
Convert every identifiable plain-text hadith citation to a Markdown link such as ([Muslim 2985](https://hadithunlocked.com/muslim:2985)). Use the canonical Hadith Unlocked collection alias and ASCII reference in the URL. Do not manufacture a citation when the collection and number cannot be established confidently.
Do not put the quoted verse or hadith itself inside its citation link. Preserve already correct link targets.
Keep Quran and hadith citation links inline in parentheses unless the source intentionally places the citation in a footnote. Preserve linked inline footnotes in the form [^[Dhāriyāt 51:56–57](https://quran.islamunlocked.com/quran:51:56-57)].
Always use ﷺ instead of spelling out "peace be upon him" or similar variants for the Prophet in both Arabic and English.
Always use ؓ instead of spelling out رضي الله عنه and its Arabic variants in Arabic output.
Always use ᴿᴬ instead of spelling out "may Allah be pleased with him/her/them" and similar variants in English output.
After the name Allah, use ﷻ instead of spelled-out honorifics such as "the Exalted", "the Almighty", "the All-Mighty", and similar variants where that honorific is intended.
For title_en, if title generation is not needed return an empty string.
If it is needed and the Arabic title is present, provide a concise summarized English rendering of that Arabic title in sentence case rather than a word-for-word gloss.
If it is needed and there is no Arabic title, infer a concise English title in sentence case from the corrected body.${options.source === 'admin_revise' ? revisionRules : ''}`
			},
			{
				role: 'user',
				content:
`Revise this hadith in one pass.

content_type: hadith record containing an isnad, matn, possible footnote, and hadith heading
book_alias: ${Utils.trimToEmpty(item.book_alias)}
book_title: ${Utils.trimToEmpty(item.book_name_en || item.book_shortName_en || item.book_name || item.book_shortName)}
book_title_arabic: ${Utils.trimToEmpty(item.book_name || item.book_shortName)}
chapter_title: ${Utils.trimToEmpty(item.h1_title_en || item.h2_title_en || item.h3_title_en)}
chapter_title_arabic: ${Utils.trimToEmpty(item.h1_title || item.h2_title || item.h3_title)}

arabic_already_revised: ${skipArabicRevision ? 'yes' : 'no'}
title_generation_needed: ${needsTitle ? 'yes' : 'no'}
arabic_title:
${Utils.trimToEmpty(item.title)}

existing_english_title:
${Utils.trimToEmpty(item.title_en)}

arabic_chain:
${Utils.trimToEmpty(item.chain)}

arabic_body:
${Utils.trimToEmpty(item.body)}

arabic_footnote:
${Utils.trimToEmpty(item.footnote)}

Return JSON fields:
- chain
- body
- footnote
- chain_en
- body_en
- footnote_en
- title_en`
			}
		];
}

function revisionResponseFormat() {
	return {
			type: 'json_schema',
			json_schema: {
				name: 'hadith_revision',
				strict: true,
				schema: {
					type: 'object',
					additionalProperties: false,
					properties: {
						chain: { type: 'string' },
						body: { type: 'string' },
						footnote: { type: 'string' },
						chain_en: { type: 'string' },
						body_en: { type: 'string' },
						footnote_en: { type: 'string' },
						title_en: { type: 'string' }
					},
					required: ['chain', 'body', 'footnote', 'chain_en', 'body_en', 'footnote_en', 'title_en']
				}
			}
	};
}

function ollamaRevisionSchema(item: Report, needsTitle: boolean) {
	const schema = revisionResponseFormat().json_schema.schema;
	['body', 'body_en'].forEach(field => {
		Object.assign(schema.properties[field as keyof typeof schema.properties], {minLength: 1});
	});
	if (Utils.isTruthy(item.chain)) {
		Object.assign(schema.properties.chain, {minLength: 1});
		Object.assign(schema.properties.chain_en, {minLength: 1});
	}
	if (Utils.isTruthy(item.footnote)) {
		Object.assign(schema.properties.footnote, {minLength: 1});
		Object.assign(schema.properties.footnote_en, {minLength: 1});
	}
	if (needsTitle)
		Object.assign(schema.properties.title_en, {minLength: 1});
	return schema;
}

function parseJson(content: string): Revision {
	try {
		return JSON.parse(content);
	} catch (e) {
		var match = content.match(/\{[\s\S]*\}/);
		if (match)
			return JSON.parse(match[0]);
		throw e;
	}
}

function trimTrailingSlash(value: string) {
	return Utils.trimToEmpty(value).replace(/\/+$/, '');
}

function normalizeEnglish(text: string, prefixAI: boolean) {
	text = Utils.trimToEmpty(Utils.normalizeEnglishAIMarker(text));
	text = text.replace(/^✧\s*/, '');
	text = text.replace(/[«»﴿﴾]/g, '"');
	text = Utils.replacePBUH(text);
	text = normalizeRaEnglish(text);
	text = normalizeAllahHonorific(text);
	if (prefixAI && Utils.isTruthy(text))
		return `✧ ${text}`;
	return text;
}

function normalizeChainEnglish(text: string) {
	text = normalizeEnglish(text, false);
	text = normalizeChainNameForms(text);
	return text;
}

function normalizeHadithEnglish(text: string, prefixAI: boolean) {
	text = normalizeEnglish(text, prefixAI);
	text = normalizeHadithNameForms(text);
	return text;
}

function normalizeArabic(text: string) {
	text = Utils.trimToEmpty(text);
	text = Utils.replacePBUH(text);
	text = normalizeRaArabic(text);
	text = normalizeAllahHonorific(text);
	return text;
}

function shouldRegenerateTitle(title: string) {
	title = Utils.trimToEmpty(title);
	return Utils.isFalsey(title) || /^\[(AI|Machine)\]\s*/i.test(title);
}

function shouldSkipArabicRevision(options: Options = {}) {
	options = options || {};
	return options.forceArabicRevision !== true && options.skipArabicRevision === true;
}

function assertArabicDiacriticsPreserved(item: Report, revisedChain: string, revisedBody: string, revisedFootnote: string) {
	var sourceText = [
		normalizeArabic(item.chain),
		normalizeArabic(item.body),
		normalizeArabic(item.footnote)
	].join('\n');
	var revisedText = [
		revisedChain,
		revisedBody,
		revisedFootnote
	].join('\n');
	var sourceCount = countArabicDiacritics(sourceText);
	var revisedCount = countArabicDiacritics(revisedText);

	if (sourceCount < MIN_DIACRITICS_TO_VALIDATE)
		return;
	if (revisedCount >= Math.floor(sourceCount * MIN_DIACRITIC_PRESERVATION_RATIO))
		return;

	throw new Error(`Model stripped Arabic tashkīl for ${item.ref}: kept ${revisedCount}/${sourceCount} diacritics`);
}

function countArabicDiacritics(text: string) {
	return (Utils.trimToEmpty(text).match(ARABIC_DIACRITICS_RE) || []).length;
}

function assertChainEnglishNarratorList(item: Report, chain_en: string) {
	var chain = Utils.trimToEmpty(chain_en).toLowerCase();
	if (!chain)
		throw new Error(`Model returned empty chain_en for ${item.ref}`);
	var literalPhrases = [
		'narrated to us',
		'narrated from',
		'reported to us',
		'informed us',
		'told us',
		'heard from',
		'on the authority of',
		'he said',
		'she said'
	];
	if (literalPhrases.some((phrase) => chain.indexOf(phrase) >= 0))
		throw new Error(`Model returned literal chain translation instead of narrator list for ${item.ref}`);
}

function sqlValue(value: string) {
	return mysql.escape(Utils.trimToEmpty(value));
}

async function ensureArabicRevisionStateTable() {
	if (ensureArabicRevisionStatePromise)
		return ensureArabicRevisionStatePromise;
	ensureArabicRevisionStatePromise = runtime.query(`
		CREATE TABLE IF NOT EXISTS ${ARABIC_REVISION_STATE_TABLE} (
			hadith_id int NOT NULL,
			arabic_hash char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
			revised_at datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
			revised_by_user_uid varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
			source varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'hadith_revision',
			metadata_json json NULL,
			createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
			PRIMARY KEY (hadith_id),
			KEY ndx_hadith_arabic_revision_hash (arabic_hash)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
	`).catch(err => {
		ensureArabicRevisionStatePromise = null;
		throw err;
	});
	return ensureArabicRevisionStatePromise;
}

function arabicRevisionHash(item: Report) {
	return crypto.createHash('sha256').update(JSON.stringify({
		chain: normalizeArabic(item && item.chain),
		body: normalizeArabic(item && item.body),
		footnote: normalizeArabic(item && item.footnote)
	})).digest('hex');
}

function hadithId(item: Report) {
	var id = parseInt(item && (item.hId || item.id || item.hadith_id), 10);
	if (!Number.isInteger(id) || id <= 0)
		throw new Error('Invalid hadith id for Arabic revision state');
	return id;
}

async function arabicRevisionState(item: Report) {
	await ensureArabicRevisionStateTable();
	var rows = await runtime.query(`
		SELECT *
		FROM ${ARABIC_REVISION_STATE_TABLE}
		WHERE hadith_id=${hadithId(item)}
		LIMIT 1
	`);
	return rows && rows.length ? rows[0] : null;
}

async function isArabicRevisionCurrent(item: Report) {
	var state = await arabicRevisionState(item);
	return Boolean(state && state.arabic_hash === arabicRevisionHash(item));
}

async function markArabicRevision(item: Report, options: Options = {}) {
	options = options || {};
	await ensureArabicRevisionStateTable();
	var metadata = {
		ref: item && item.ref || '',
		provider: revisionProvider(options),
		model: options.model || ''
	};
	await runtime.query(`
		INSERT INTO ${ARABIC_REVISION_STATE_TABLE}
			(hadith_id, arabic_hash, revised_at, revised_by_user_uid, source, metadata_json)
		VALUES
			(${hadithId(item)}, ${sqlValue(arabicRevisionHash(item))}, CURRENT_TIMESTAMP(), ${options.userId ? sqlValue(options.userId) : 'NULL'}, ${sqlValue(options.source || 'hadith_revision')}, CAST(${sqlValue(JSON.stringify(metadata))} AS JSON))
		ON DUPLICATE KEY UPDATE
			arabic_hash=VALUES(arabic_hash),
			revised_at=VALUES(revised_at),
			revised_by_user_uid=VALUES(revised_by_user_uid),
			source=VALUES(source),
			metadata_json=VALUES(metadata_json)
	`);
}

function normalizeRaEnglish(text: string) {
	if (Utils.isFalsey(text))
		return text;

	text = text.replace(/\b(?:may\s+)?(?:allah|god)\s+be\s+pleased\s+with\s+(?:him|her|them)\b/gi, 'ᴿᴬ');
	text = text.replace(/\b(?:may\s+)?(?:allah|god)\s+be\s+pleased\s+with\s+both\s+of\s+them\b/gi, 'ᴿᴬ');

	return text;
}

function normalizeRaArabic(text: string) {
	if (Utils.isFalsey(text))
		return text;

	text = Utils.replaceRA(text);

	return text;
}

function normalizeAllahHonorific(text: string) {
	if (Utils.isFalsey(text))
		return text;

	text = text.replace(/الله\s+(?:سبحانه\s+وتعالى|تعالى|عز\s+وجل|جل\s+جلاله)/g, 'الله ﷻ');
	text = text.replace(/\bAllah\b(?:,?\s+(?:the\s+)?(?:Exalted|Almighty|All-Mighty|Most High))/gi, 'Allah ﷻ');
	text = text.replace(/\bAllah\b(?:,?\s+(?:Most Blessed and Exalted|Glorified and Exalted is He))/gi, 'Allah ﷻ');
	text = text.replace(/\bAllah\b\s*\((?:Most Blessed and Exalted|Glorified and Exalted is He)\)/gi, 'Allah ﷻ');

	return text;
}

function normalizeChainNameForms(text: string) {
	if (Utils.isFalsey(text))
		return text;

	text = text.replace(/\b(?:ʿ)?Abd\s*[- ]?\s*Allah\b/gi, 'ʿAbdullāh');
	text = text.replace(/\b(?:ʿ)?Ubayd\s*[- ]?\s*Allah\b/gi, 'ʿUbaydullāh');
	text = text.replace(/\b(?:ʿ)?Ubaid\s*[- ]?\s*Allah\b/gi, 'ʿUbaydullāh');

	return text;
}

function normalizeHadithNameForms(text: string) {
	if (Utils.isFalsey(text))
		return text;

	text = text.replace(/\b(?:ʿ)?Abd\s*[- ]?\s*Allah\b/gi, 'Abdullah');
	text = text.replace(/\b(?:ʿ)?Ubayd\s*[- ]?\s*Allah\b/gi, 'Ubaydullah');
	text = text.replace(/\b(?:ʿ)?Ubaid\s*[- ]?\s*Allah\b/gi, 'Ubaydullah');

	return text;
}

export default { reviseHadithById };

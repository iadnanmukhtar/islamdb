import { trimToEmpty } from "./text.js";
import axios from "axios";

import * as cheerio from "cheerio";
import Arabic from "./Arabic.js";


import debugModule from "./Debug.js";


import sharhdisplaynameModule from "../../sharh/services/SharhDisplayName.js";

import contentMarkdown from "../../notebook/services/ContentMarkdown.js";

import runtime from "../../../runtime.js";



const debug = debugModule('hadithdb:Utils');





import DiskCache from "./DiskCache.js";
class Utils extends DiskCache {
	static DEFAULT_HADITH_BASE_URL = 'https://hadithunlocked.com';

	static DEFAULT_QURAN_BASE_URL = 'https://quran.islamunlocked.com';

	static articleBodyHtml(html: string) {
		if (!/<h1(?:\s|>)/i.test(html || '')) return html;
		const $ = cheerio.load(html, null, false);
		$('h1,h2,h3,h4,h5').each((_, heading) => {
			heading.name = 'h' + (Number(heading.name.slice(1)) + 1);
		});
		return $.html();
	}

	static sharhDisplayName(book: Record<string,unknown>, title = "") { return sharhdisplaynameModule.displayName(book, title); }
	static sharhArabicDisplayName(book: Record<string,unknown>, title = "") { return sharhdisplaynameModule.displayName(book, title, 'ar'); }

	static formatHadithHeadingNumber(value: string | number) {
		var text = Arabic.toLatinDigits(String(value === 0 ? '0' : Utils.trimToEmpty(value)));
		if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text))
			return text;
		var number = Number(text);
		if (!Number.isFinite(number))
			return text;
		return Number.isInteger(number) ? number.toString() : number.toFixed(2);
	}

	static canonicalHadithHeadingPath(value: string) {
		value = Utils.trimToEmpty(value);
		if (!value || /^https?:\/\//i.test(value))
			return value;
		var match = value.match(/^([^?#]*)(.*)$/);
		var pathname = match ? match[1] : value;
		var suffix = match ? match[2] : '';
		var prefix = pathname.charAt(0) === '/' ? '/' : '';
		var segments = pathname.replace(/^\/+/, '').split('/').filter(Boolean);
		if (segments.length < 2 || segments.length > 4)
			return value;
		for (var index = 1; index < segments.length; index++)
			segments[index] = Utils.formatHadithHeadingNumber(segments[index]);
		return `${prefix}${segments.join('/')}${suffix}`;
	}

	static truncate(s: string, n: number, useWordBoundary: boolean = false, before: boolean = false, useHTML: boolean = false) {
		if (!s || s.length <= n) { return s; }
		s = s.replace(/<\/?[^>]+>/g, '');
		var ts = s.slice(0, n - 1);
		ts = useWordBoundary ? ts.slice(0, ts.lastIndexOf(" ")) : ts;
		if (before)
			return (useHTML ? '&hellip;' : '...') + ts;
		else
			return ts + (useHTML ? '&hellip;' : '...');
	}

	static isFalsey(o: unknown) {
		return o === undefined || o === null || o === false || Utils.trimToEmpty(o) === '';
	}

	static isTruthy(o: unknown) {
		return !Utils.isFalsey(o);
	}

	static wordCount(s: string) {
		return s.split(' ').length;
	}

	static trimToEmpty = trimToEmpty;

	static emptyIfNull<T>(s: T): NonNullable<T> | "" {
		return s ?? "";
	}


	static markdownToHtml(markdown: string, options = {}) {
		markdown = Utils.emptyIfNull(markdown);
		if (markdown === '')
			return '';
		return contentMarkdown.renderCached(markdown, { propheticSpeech: true, ...options }).trim();
	}

	static escapeMarkdownText(text: string) {
		return Utils.emptyIfNull(text).toString().replace(/([\\()[\]_*`~>#+\-=|{}.!])/g, '\\$1');
	}

	static stripQuranDisplayFootnotes(value: string) {
		value = Utils.emptyIfNull(value).toString();
		if (!value)
			return '';
		return value
			.replace(/\r\n?/g, '\n')
			.replace(/(?:^|\n)[ \t]*\[\^[^\]\n]+\]:[^\n]*(?:\n[ \t]+[^\n]*)*/g, '\n')
			.replace(/\[\^[^\]\n]+\]/g, '')
			.replace(/(?:\\\[|\[)(?:\\\[|\[)([\s\S]*?)(?:\\\]|\])(?:\\\]|\])/g, '')
			.replace(/[ \t]+\n/g, '\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
	}

	static stripQuranDisplayFootnoteHtml(html: string) {
		html = Utils.emptyIfNull(html).toString();
		if (!html)
			return '';
		return html
			.replace(/<sup\b(?=[^>]*class=["'][^"']*\bfootnote-ref\b[^"']*["'])[^>]*>[\s\S]*?<\/sup>/gi, '')
			.replace(/<a\b(?=[^>]*href=["']#[^"']*fn[^"']*["'])[^>]*>[\s\S]*?<\/a>/gi, '')
			.replace(/<hr\b(?=[^>]*class=["'][^"']*\bfootnotes-sep\b[^"']*["'])[^>]*>/gi, '')
			.replace(/<section\b(?=[^>]*class=["'][^"']*\bfootnotes\b[^"']*["'])[^>]*>[\s\S]*?<\/section>/gi, '')
			.replace(/<(?:footer|div)\b(?=[^>]*class=["'][^"']*\bfootnote\b[^"']*["'])[^>]*>[\s\S]*?<\/(?:footer|div)>/gi, '')
			.trim();
	}

	static quranDisplayMarkdownToHtml(markdown: string) {
		markdown = Utils.stripQuranDisplayFootnotes(markdown);
		if (!markdown)
			return '';
		return Utils.stripQuranDisplayFootnoteHtml(Utils.markdownToHtml(markdown, { propheticSpeech: false }));
	}

	static heroReadingText(markdown: string) {
		const html = Utils.quranDisplayMarkdownToHtml(markdown);
		const $ = cheerio.load(html, null, false);
		$('sup').filter((_, node) => /^[\s\[\]()\p{Nd}*†‡]+$/u.test($(node).text())).remove();
		$('img').each((_, node) => { $(node).replaceWith($('<span>').text($(node).attr('alt') || '')); });
		$('br, p, div, li, tr, td, th, pre, blockquote, h1, h2, h3, h4, h5, h6').after(' ');
		return $.root().text().replace(/\[\p{Nd}+\]|[⁰¹²³⁴⁵⁶⁷⁸⁹]+/gu, '').replace(/\s+/g, ' ').trim();
	}

	static escSQL(s: string) {
		if (s) {
			s = s.trim().replace(/(['"])/g, '\\$1');
			s = s.replace(/\n/, '\\n');
		}
		return s;
	}

	static reverse(s: string) {
		return s.split("").reverse().join("");
	}

	static sql(s: string) {
		if (s)
			return s.replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
		return s;
	}

	static getOpenAIModel(model: string | null = null) {
		if (Utils.isTruthy(model))
			return Utils.trimToEmpty(model);
		if (runtime.settings?.openAI && Utils.isTruthy(runtime.settings.openAI.model))
			return Utils.trimToEmpty(runtime.settings.openAI.model);
		throw new Error('settings.openAI.model is required');
	}

	static classicalIslamicLiteraturePrompt() {
		return `Treat the source as classical Islamic literature by default. Use the technical meanings established by the content type and its book context, especially for hadith, hadith headings, tafsir, sirah, fiqh, isnad, and rijal terminology. Preserve names, citations, honorifics, doctrinal and legal nuance, and the distinction between source text and commentary. Do not modernize, flatten, summarize, or add interpretation. In translated or transliterated personal names, render ibn/bin as "b." and bint as "bt.".`;
	}

	static async openai(model: string | null = null, prompt?: string | string[]) {
		if (prompt === undefined) {
			prompt = model || "";
			model = null;
		}
		model = Utils.getOpenAIModel(model);
		if (!Array.isArray(prompt))
			prompt = [prompt];
		var data = {
			model: model,
			messages: [{
				role: 'system',
				content: Utils.classicalIslamicLiteraturePrompt()
			}]
		};
		for (var p of prompt)
			data.messages.push({
				role: 'user',
				content: p
			});
		var res = null;
		const t0 = Date.now();
		try {
			debug(`OpenAI chat start model=${model} prompts=${prompt.length}`);
			res = await axios.post(`https://api.openai.com/v1/chat/completions`, JSON.stringify(data), {
				headers: {
					'Content-Type': 'application/json',
					'Authorization': `Bearer ${runtime.settings.openAI.key}`
				}
			});
			const elapsedMs = Date.now() - t0;
			debug.slow('OpenAI chat completions', elapsedMs, `model=${model} prompts=${prompt.length}`);
			debug(`OpenAI ${model} ${prompt}:\n${res.data.choices[0].message.content}`);
		} catch (e) {
			debug.error(`OpenAI chat failed model=${model} prompts=${prompt.length} elapsedMs=${Date.now() - t0} status=${axios.isAxiosError(e) ? e.response?.status : 'n/a'}: ${String(e)}\n${e instanceof Error ? e.stack : ''}`);
			throw e;
		}
		return res.data.choices[0].message.content;
	}

	static replacePBUH(s: string) {
		if (Utils.isFalsey(s))
			return s;
		s = s.replace(/(?:\(\s*)?may\s+(?:Allah|God)\s+be\s+pleased\s+with\s+(?:the\s+)?Prophet(?:\s+Muhammad)?(?:\s*\))?/gi, ' ﷺ ');
		const arabicMark = '[\\u0610-\\u061A\\u0640\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]*';
		const pbuhArabic = new RegExp(
			`ص${arabicMark}ل${arabicMark}[ىي]${arabicMark}\\s+` +
			`[اٱ]?${arabicMark}ل${arabicMark}ل${arabicMark}ه${arabicMark}\\s+` +
			`ع${arabicMark}ل${arabicMark}ي${arabicMark}ه${arabicMark}\\s+` +
			`(?:و${arabicMark}\\s*(?:ع${arabicMark}ل${arabicMark}[ىي]${arabicMark}\\s+)?[آا]${arabicMark}ل${arabicMark}ه${arabicMark}\\s+)?` +
			`و${arabicMark}س${arabicMark}ل${arabicMark}م${arabicMark}(?![\\u0621-\\u063A\\u0641-\\u064A])`,
			'gu'
		);
		s = s.replace(/[\[\(]]PBUH[\]\)]/g, ' ﷺ ');
		s = s.replace(/[\[\(]SAW[\]\)]/g, ' ﷺ ');
		s = s.replace(/[\[\(]peace be upon him[\]\)]/g, ' ﷺ ');
		s = s.replace(/peace be upon him/g, ' ﷺ ');
		s = s.replace(/[\[\(]pbuh[\]\)]/g, ' ﷺ ');
		s = s.replace(/, peace be upon him, /g, ' ﷺ ');
		s = s.replace(/[\[\(]ﷺ[\]\)]/g, ' ﷺ ');
		s = s.replace(/صلى الله عليه وسلم/g, ' ﷺ ');
		s = s.replace(pbuhArabic, ' ﷺ ');
		return s;
	}

	static replaceRA(s: string) {
		if (Utils.isFalsey(s))
			return s;
		s = s.replace(/(?:\(\s*)?may\s+(?:Allah|God)(?:\s+the\s+Most\s+High)?\s+be\s+pleased\s+with\s+(?:him|her|them(?:\s+(?:all|both))?)(?:\s*\))?/gi, ' ؓ ');
		const arabicMark = '[\\u0610-\\u061A\\u0640\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]*';
		const marked = (letters:string) => [...letters].map(letter => `${letter}${arabicMark}`).join('');
		const pronoun = ['هما', 'كما', 'هم', 'هن', 'ها', 'كم', 'كن', 'ه', 'ك', 'ي', 'ا']
			.map(marked).join('|');
		const raArabic = new RegExp(
			`ر${arabicMark}ض${arabicMark}[ىي]${arabicMark}\\s+` +
			`[اٱ]?${arabicMark}ل${arabicMark}ل${arabicMark}ه${arabicMark}\\s+` +
			`(?:ت${arabicMark}ع${arabicMark}ا${arabicMark}ل${arabicMark}[ىي]${arabicMark}\\s+)?` +
			`ع${arabicMark}ن${arabicMark}(?:${pronoun})(?![\\u0621-\\u063A\\u0641-\\u064A])`,
			'gu'
		);
		return s.replace(raArabic, ' ؓ ');
	}

	static normalizeArabicHonorifics(s: string) {
		if (Utils.isFalsey(s))
			return s;
		return Utils.replaceRA(Utils.replacePBUH(s))
			.replace(/-\s*([ؓﷺ])\s*-/gu, ' $1 ');
	}

	static normalizeEnglishAIMarker(s: string) {
		if (s === null || s === undefined)
			return s;
		return String(s).replace(/\[(?:Machine|AI)\]/gi, '✧');
	}

	static quranBaseUrl(req: Partial<import("express").Request> | undefined) {
		var site = runtime.settings.site;
		if (Utils.isLocalhostRequest(req))
			return Utils.requestOrigin(req) || '';
		if (Utils.isLocalTldRequest(req) && site.quranUrlLocal)
			return Utils.withRequestPort(req, site.quranUrlLocal);
		return site.quranUrl || Utils.DEFAULT_QURAN_BASE_URL;
	}

	static hadithBaseUrl(req: Partial<import("express").Request> | undefined) {
		var site = runtime.settings.site;
		if (Utils.isLocalhostRequest(req))
			return Utils.requestOrigin(req) || '';
		if (Utils.isLocalTldRequest(req) && site.urlLocal)
			return Utils.withRequestPort(req, site.urlLocal);
		return site.url || Utils.DEFAULT_HADITH_BASE_URL;
	}

	static requestOrigin(req: Partial<import("express").Request> | undefined) {
		var host = '';
		if (req && typeof req.get === 'function')
			host = req.get('host') || '';
		if (!host && req && req.headers)
			host = req.headers.host || '';
		host = host.toString().trim();
		if (!host)
			return '';
		var protocol = (req && req.protocol ? req.protocol : 'http').toString().replace(/:$/, '');
		return `${protocol}://${host}`;
	}

	static withRequestPort(req: Partial<import("express").Request> | undefined, baseUrl: string) {
		var port = Utils.requestPort(req);
		if (!port)
			return baseUrl;
		try {
			var url = new URL(baseUrl);
			url.port = port;
			return url.origin;
		} catch (err) {
			return baseUrl;
		}
	}

	static requestPort(req: Partial<import("express").Request> | undefined) {
		var host = '';
		if (req && typeof req.get === 'function')
			host = req.get('host') || '';
		if (!host && req && req.headers)
			host = req.headers.host || '';
		host = host.toString().trim();
		var match = host.match(/:(\d+)$/);
		if (!match || match[1] === '80' || match[1] === '443')
			return '';
		return match[1];
	}

	static isLocalTldRequest(req: Partial<import("express").Request> | undefined) {
		var env = (process.env.ENV || '').toString().trim().toLowerCase();
		if (env === 'prod' || env === 'production')
			return false;
		var hostname = (req && req.hostname ? req.hostname : '').toString().toLowerCase();
		return hostname.endsWith('.local');
	}

	static isLocalhostRequest(req: Partial<import("express").Request> | undefined) {
		var hostname = (req && req.hostname ? req.hostname : '').toString().toLowerCase();
		var octets = hostname.split('.');
		var isPrivateIpv4 = octets.length === 4
			&& octets.every(octet => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
			&& (octets[0] === '10' || (octets[0] === '192' && octets[1] === '168'));
		return hostname === 'localhost'
			|| hostname.endsWith('.localhost')
			|| hostname === '127.0.0.1'
			|| isPrivateIpv4
			|| hostname === '::1'
			|| hostname === '[::1]';
	}

	static isQuranSubdomainRequest(req: Partial<import("express").Request> | undefined) {
		var hostname = (req && req.hostname ? req.hostname : '').toString().toLowerCase();
		return hostname.split('.')[0] === 'quran';
	}

	static quranPath(path: string) {
		if (!path)
			return path;
		path = path.toString();
		if (/^https?:\/\//i.test(path))
			return path;
		var match = path.match(/^([^?#]*)(.*)$/);
		var pathname = match ? match[1] : path;
		var suffix = match ? match[2] : '';
		if (pathname.charAt(0) !== '/')
			pathname = '/' + pathname;
		if (pathname === '/quran' || pathname.indexOf('/quran/') === 0 || pathname.indexOf('/quran:') === 0)
			return pathname + suffix;
		if (/^\/\d/.test(pathname) || /^\/[a-z][a-z0-9_-]*[:/]/i.test(pathname))
			return `/quran${pathname}${suffix}`;
		return pathname + suffix;
	}

	static isQuranUrlPath(path: string) {
		if (!path)
			return false;
		path = path.toString();
		path = path.split(/[?#]/)[0];
		return path === '/quran'
			|| path === 'quran'
			|| path.indexOf('/quran/') === 0
			|| path.indexOf('quran/') === 0
			|| path.indexOf('/quran:') === 0
			|| path.indexOf('quran:') === 0;
	}

	static quranUrl(req: Partial<import("express").Request> | undefined, path: string) {
		if (/^https?:\/\//i.test((path || '').toString()))
			return path;
		var editionScript = req && req.query && req.query.script;
		if (typeof editionScript === 'string' && ['uthmani', 'indo-pak', 'warsh'].includes(editionScript) && /^\/(?:quran\/)?page(?:\/|[?#]|$)/.test(path || '')) {
			var editionUrl = new URL(path, 'http://localhost');
			if (!editionUrl.searchParams.has('script'))
				editionUrl.searchParams.set('script', editionScript);
			path = editionUrl.pathname + editionUrl.search + editionUrl.hash;
		}
		var quranPath = Utils.quranPath(path);
		if (!Utils.isLocalhostRequest(req))
			return Utils.quranBaseUrl(req) + quranPath;
		if (Utils.isQuranSubdomainRequest(req))
			return quranPath;
		return path;
	}

	static quranStudySectionPath(heading: Record<string,unknown>, translationSlug = "") {
		translationSlug = Utils.trimToEmpty(translationSlug);
		if (!/^[A-Za-z0-9_-]+$/.test(translationSlug))
			translationSlug = '';
		var path = `/quran${translationSlug ? `/${encodeURIComponent(translationSlug)}` : ''}`;
		if (!heading || typeof heading !== 'object')
			return path;
		var surah = Number(heading.surah ?? heading.h1 ?? heading.number);
		if (!Number.isInteger(surah) || surah < 1 || surah > 114)
			return path;
		path += `/${surah}`;
		var section = Number(heading.section ?? heading.h2);
		if (!Number.isInteger(section) || section < 1)
			return path;
		path += `/${section}`;
		var subsection = Number(heading.subsection ?? heading.h3);
		if (Number.isInteger(subsection) && subsection > 0)
			path += `/${subsection}`;
		return path;
	}

	static urlFor(req: Partial<import("express").Request> | undefined, path: string) {
		if (Utils.isQuranUrlPath(path))
			return Utils.quranUrl(req, path);
		if (!Utils.isLocalhostRequest(req) && Utils.isQuranSubdomainRequest(req)) {
			path = (path || '').toString();
			if (/^https?:\/\//i.test(path))
				return path;
			if (path.charAt(0) !== '/')
				path = '/' + path;
			return Utils.hadithBaseUrl(req) + path;
		}
		return path;
	}


}

export default Utils;

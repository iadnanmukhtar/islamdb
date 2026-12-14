import MarkdownIt from "markdown-it";
import footnotes from "markdown-it-footnote";
import { inlineArabicHtml, installInlineArabic } from "../../../shared/markdown-inline-arabic.js";
import { installHistoryMarkdown } from "../../../shared/history-markdown.js";
import { shareVerseText, verseScriptBody, verseScriptEnding } from "../../../shared/verse-script.js";
import tafsir from "../quran/services/Tafsir.js";
import type { EpubEntry, EpubParent, EpubSources } from "./epub-sources.js";

const markdown = new MarkdownIt({xhtmlOut: true}).use(footnotes);
installInlineArabic(markdown);
installHistoryMarkdown(markdown, {inline:false});
// Preserve quotation scope across inline emphasis and links without wrapping markup itself.
markdown.renderer.rules.text = (tokens, i, _options, env) => {
  const text = tokens[i].content;
  const regular = (value: string) => env.arabic ? xml(value) : inlineArabicHtml(value, xml);
  if (!env.ayah && !/[﴿﴾]/u.test(text)) return regular(text);
  return text.split(/(?=﴿)|(?<=﴾)/u).map(run => {
    if (run.startsWith("﴿")) env.ayah = true;
    const html = env.ayah ? '<span class="quran-ayah" lang="ar">' + xml(run) + "</span>" : regular(run);
    if (run.endsWith("﴾")) env.ayah = false;
    return html;
  }).join("");
};
markdown.renderer.rules.image = (tokens, i) => xml(tokens[i].content);
markdown.renderer.rules.link_open = (tokens, i) => {
  const href = tokens[i].attrGet("href") || "";
  return /^https?:\/\//i.test(href) ? '<a href="' + xml(href) + '">' : "<span>";
};
markdown.renderer.rules.link_close = (tokens, i) => {
  for (let j = i - 1; j >= 0; j--)
    if (tokens[j].type === "link_open") return /^https?:\/\//i.test(tokens[j].attrGet("href") || "") ? "</a>" : "</span>";
  return "</span>";
};

// Each language of each passage is rendered separately inside a shared XHTML chapter.
const rules = markdown.renderer.rules;
type NoteToken = {meta: {id:number; subId?:number; label?:string}};
function noteIds(token: NoteToken, prefix: string) {
  const note = prefix + "-fn-" + (token.meta.id + 1);
  return {note, ref:note + "-ref-" + ((token.meta.subId || 0) + 1)};
}
function noteNumber(token: NoteToken, offset?: number) {
  if (offset != null) return offset + token.meta.id + 1;
  return /^\p{Nd}+$/u.test(token.meta.label || "") ? token.meta.label : token.meta.id + 1;
}
rules.footnote_ref = (tokens, i, _options, env) => {
  const token = tokens[i];
  const {note, ref} = noteIds(token, env.prefix);
  return `<sup><a epub:type="noteref" role="doc-noteref" id="${ref}" href="#${note}">${xml(noteNumber(token, env.noteOffset))}</a></sup>`;
};
rules.footnote_block_open = rules.footnote_block_close = () => "";
rules.footnote_open = (tokens, i, _options, env) =>
  `<aside epub:type="footnote" role="doc-footnote" id="${noteIds(tokens[i], env.prefix).note}"><sup>${xml(noteNumber(tokens[i], env.noteOffset))}</sup>`;
rules.footnote_close = () => "</aside>\n";
rules.footnote_anchor = (tokens, i, _options, env) =>
  ` <a role="doc-backlink" aria-label="Return to reference" href="#${noteIds(tokens[i], env.prefix).ref}">↩</a>`;

type Field = {name: string; text: string};
const invalidXml = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
// Only the renderer can insert this boundary. Strip it from all input before joining.
// Parse each field as its own block but resolve footnotes across the entire language.
const boundary = "\uFFFF";
markdown.core.ruler.before("block", "epub-fields", state => {
  const fields: Field[] | undefined = state.env.fields;
  if (!fields) return;
  const parts = state.src.split(boundary);
  state.src = "";
  for (const [index, field] of fields.entries()) {
    const open = new state.Token("div_open", "div", 1);
    open.attrSet("class", "epub-" + field.name);
    state.tokens.push(open);
    state.md.block.parse(parts[index], state.md, state.env, state.tokens);
    state.tokens.push(new state.Token("div_close", "div", -1));
  }
});

function passageMarkdown(text: string, notes: string[], arabic: boolean) {
  let definitions = "";
  for (const [index, raw] of notes.entries()) {
    const note = raw.replace(invalidXml, "");
    if (/^\[\^[^\]\n]+\]:/m.test(note)) {
      definitions += "\n\n" + tafsir.prepareMarkdownFootnotesForRendering(note);
    } else {
      // A standalone editorial note applies to the passage as a whole.
      let label = "editorial-" + (index + 1);
      while (text.includes("[^" + label + "]") || definitions.includes("[^" + label + "]")) label += "-";
      text = text.trimEnd() + "[^" + label + "]";
      definitions += "\n\n[^" + label + "]: " + note.trim().replace(/\n/g, "\n    ");
    }
  }
  // Preserve source definitions even when an edition omitted the inline callout.
  const references = new Set(Array.from(text.matchAll(/\[\^([^\]\n]+)\](?!:)/g), m => m[1]));
  const missing = Array.from((text + definitions).matchAll(/^\[\^([^\]\n]+)\]:/gm), m => m[1])
    .filter(label => !references.has(label));
  if (missing.length) text = [...new Set(missing)].map(label => "[^" + label + "]").join("") + "\n\n" + text;
  const source = tafsir.inlineFootnoteLinksToMarkdown(text + definitions);
  return arabic ? tafsir.bracketedFootnotesToMarkdown(source) : source;
}

function renderPassageNotes(fields: Field[], notes: string[], prefix: string, arabic: boolean, history = false) {
  if (!fields.length) fields.push({name:"body", text:""});
  const text = fields.map(f => f.text.replace(invalidXml, "")).join("\n\n" + boundary + "\n\n");
  return markdown.render(passageMarkdown(text, notes, arabic), {prefix, arabic, fields, history});
}

export function xml(value: unknown) {
  return markdown.utils.escapeHtml(String(value ?? "")).replace(invalidXml, "");
}

export function description(value: string) {
  return markdown.render(value.replace(invalidXml, ""), {prefix:"details"});
}

type Language = "ar" | "en" | "ur";
type Verse = {row: EpubEntry; id:string; href:string};
type Context = {
  type: string; id: string; ref: string; href: string; reference: string;
  languages: Set<string>; opening?: string; parent?: EpubParent; sources?: EpubSources;
  translation?: Verse[]; passageTitle?: string;
};

function language(lang: Language) {
  return `lang="${lang}" xml:lang="${lang}" dir="${lang === "en" ? "ltr" : "rtl"}"`;
}

function surahOpening(surah: number, title: string, context: Context) {
  const heading = title === "Surah " + surah ? title : surah + ". " + title;
  let html = "<h3>" + xml(heading) + "</h3>";
  if (surah !== 1 && surah !== 9) {
    context.languages.add("ar");
    html += `<p ${language("ar")}>﷽</p>`;
    const translation = context.sources?.basmalah;
    if (translation) {
      const lang = translation.text_en ? "en" : translation.text_ur ? "ur" : "ar";
      const value = shareVerseText(translation.text_en || translation.text_ur || translation.text || "");
      if (value) {
        context.languages.add(lang);
        html += `<p ${language(lang)}>${markdown.renderInline(value, {arabic:lang === "ar"})}</p>`;
      }
    }
  }
  return '<div class="epub-opening">' + html + "</div>";
}

function quranSource(row: EpubEntry, context: Context) {
  const verses = context.sources?.verses;
  if (!verses) return "";
  const passage: string[] = [];
  const to = Number(context.translation?.at(-1)?.row.ayahTo ?? row.ayahTo);
  for (let n = Number(row.ayahFrom); n <= to; n++) {
    const verse = verses.get(row.surah + ":" + n);
    // Never display a partial passage as the whole range.
    if (!verse) return "";
    const ending = n ? "\u00a0" + verseScriptEnding(n) : "";
    const style = n ? "quran-ayah" : "quran-ayah epub-invocation";
    passage.push(`<span class="${style}">${xml(verseScriptBody(verse))}${ending}</span>`);
  }
  if (!passage.length) return "";
  context.languages.add("ar");
  return `<div class="epub-source" ${language("ar")}>${passage.join(" ")}</div>`;
}

function sourceHadith(parent: EpubParent, lang: Language, prefix: string) {
  if (lang === "ur") return "";
  const body = lang === "ar" ? parent.body : parent.body_en;
  const note = lang === "ar" ? parent.footnote : parent.footnote_en;
  if (!body) return "";
  return renderPassageNotes([{name:"source", text:body}], note ? [note] : [], prefix + "-source", lang === "ar");
}

const languagesInOrder = ["ar", "en", "ur"] as const;

// The translator can restart the same footnote label in every ayah. Parse each
// independently, join adjacent paragraphs, and move all notes below the passage.
function translationText(verses: Verse[], languages: Set<string>) {
  const anchors = new Set(verses.map(v => v.id));
  let html = "";
  for (const lang of languagesInOrder) {
    const suffix = lang === "ar" ? "" : "_" + lang;
    let prose = "", notes = "", noteOffset = 0, paragraph = false;
    for (const {row, id, href} of verses) {
      const text = row["text" + suffix] || "";
      const footnote = row["footnotes" + suffix];
      if (!text && !footnote) continue;
      const env = {prefix:id + "-" + lang, arabic:lang === "ar", noteOffset};
      const source = passageMarkdown(text.replace(invalidXml, ""), footnote ? [footnote] : [], env.arabic);
      const tokens = markdown.parse(source, env);
      const noteStart = tokens.findIndex(t => t.type === "footnote_block_open");
      const tail = noteStart < 0 ? [] : tokens.splice(noteStart);
      const first = tokens[0], last = tokens.at(-1);
      const startsParagraph = first?.type === "paragraph_open";
      if (paragraph && !startsParagraph) prose += "</p>";
      if (startsParagraph) {
        prose += paragraph ? " " : "<p>";
        first.hidden = true;
      }
      // Each original anchor appears exactly once, including in multilingual editions.
      const anchor = anchors.delete(id) ? ` id="${xml(id)}"` : "";
      const from = Number(row.ayahFrom), to = Number(row.ayahTo);
      const label = from === to ? String(from) : from + "–" + to;
      prose += from === 0 ? `<span${anchor}></span>` :
        `<a class="epub-verse"${anchor} href="${xml(href)}">${xml(label)}</a>\u00a0`;
      paragraph = from !== 0 && last?.type === "paragraph_close";
      if (paragraph && last) last.hidden = true;
      prose += markdown.renderer.render(tokens, markdown.options, env);
      notes += markdown.renderer.render(tail, markdown.options, env);
      noteOffset += tail.filter(t => t.type === "footnote_open").length;
    }
    if (!prose) continue;
    if (paragraph) prose += "</p>";
    languages.add(lang);
    html += `<div ${language(lang)}><div class="epub-commentary">${prose}</div>${notes}</div>`;
  }
  // Some editions omit a translation for an otherwise addressable entry.
  for (const id of anchors) html += `<span id="${xml(id)}"></span>`;
  return html;
}

const fieldNames = ["title", "part", "chain", "body", "text"];
export function renderEntry(row: EpubEntry, context: Context) {
  const {id, type, ref, href, reference, parent, opening, languages} = context;
  let html = `<article id="${xml(id)}" data-ref="${xml(ref)}" class="epub-${xml(type)}"`;
  if (row.page_num != null) html += ` data-page="${xml(row.page_num)}"`;
  if (parent) html += ` data-parent="${xml(parent.name_en || parent.name)}" data-parent-ar="${xml(parent.name)}"`;
  html += `><h2><a href="${xml(href)}">${xml(reference)}</a></h2>`;
  if (opening) html += surahOpening(Number(row.surah), opening, context);
  if (context.passageTitle) html += `<h3 class="epub-passage-title">${xml(context.passageTitle)}</h3>`;
  if (row.surah) html += quranSource(row, context);
  if (context.translation) return html + translationText(context.translation, languages) + "</article>";

  for (const lang of languagesInOrder) {
    const suffix = lang === "ar" ? "" : "_" + lang;
    const fields = fieldNames.filter(k => row[k + suffix])
      .map(k => ({name:k === "text" ? "commentary" : k, text:row[k + suffix]}));
    const notes = ["footnote", "footnotes", "note"].map(k => row[k + suffix]).filter(Boolean);
    const hasContent = fields.length || notes.length;
    // Keep the Arabic original in translated commentaries without adding a
    // translation to Arabic-only editions.
    if (!hasContent && !(lang === "ar" && parent?.body)) continue;
    languages.add(lang);
    const prefix = id + "-" + lang;
    html += `<div ${language(lang)}>`;
    if (parent) html += sourceHadith(parent, lang, prefix);
    if (hasContent) html += renderPassageNotes(fields, notes, prefix, lang === "ar", type === "sirah");
    html += "</div>";
  }
  if (row.gradeText) html += '<div class="epub-grade">' + xml(row.gradeText) + "</div>";
  return html + "</article>";
}

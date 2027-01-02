import hadithMcpResearch from "./services/HadithMcpResearch.js";
import bookGroups from "../library/services/BookGroups.js";
import { rows } from "../../db.js";
import runtime from "../../runtime.js";
import {
  maxSearchResults,
  normalize,
} from "../search/searchService.js";
import { hadithSearchScope, projectSearchHits, scopedSearch } from "../search/hadithSearch.js";
import { sources } from "../search/sources.js";
import { decorateHadiths } from "../hadith/hadithNavigation.js";

interface SearchOptions {
  resultSize: number;
  resultLimit?: number;
  redactLogs?: boolean;
  excludeQuranAndTafsir?: boolean;
  tafsirAliases?: string[];
  mcpHadithReference?: string;
  sort?: string;
}

const bookFields =
  "b.alias book_alias,b.name book_name,b.name_en book_name_en,b.shortName book_shortName,b.shortName_en book_shortName_en";
const languageFields = "h.title,h.title_en,h.chain,h.chain_en,h.body,h.body_en";
const fields: Record<string, string> = {
  record: `h.id,${languageFields},h.footnote,h.footnote_en,editorial.note,editorial.note_en,h.num,h.numInChapter,h.h1,h.h2,h.h3,${bookFields}`,
  virtual: `h.id,v.id virtualId,${languageFields},h.footnote,h.footnote_en,v.note,v.note_en,v.num,v.numInChapter,v.h1,v.h2,v.h3,${bookFields}`,
  commentary: `c.id,c.text,c.text_en,c.surah,c.ayahFrom,c.ayahTo,b.alias commentary_alias,
    b.type commentary_type,b.lang commentary_lang,b.name commentary_name,b.name_en commentary_name_en,
    b.author commentary_author,b.author_en commentary_author_en`,
  sharh: `s.id,s.text,s.text_en,b.id bookId,CONCAT(hb.alias,':',h.num) ref,'sharh' doctype`,
};

async function records(type: string, ids: string[]) {
  const source = sources[type];
  return rows(
    `SELECT ${source.id} sourceId,${fields[type]} FROM ${source.from}
    WHERE (${source.where}) AND ${source.id} IN (${ids.map(() => "?").join(",")})`,
    ids,
  );
}

export async function lookupCommentary(
  id: number,
  profile: string,
  base: string,
) {
  const [row] = await records("sharh", [String(id)]);
  if (!row) throw new Error(`Commentary ${id} was not found.`);
  const limit =
    profile === "full" ? Infinity : profile === "compact" ? 1000 : 6000;
  return {
    commentary: {
      id: Number(row.id),
      source: hadithMcpResearch.sourceForEntry(row),
      hadith_reference: row.ref,
      hadith_collection: row.ref.split(":")[0],
      url: base + "/" + row.ref,
      text_arabic: row.text?.slice(0, limit) || null,
      text_english: row.text_en?.slice(0, limit) || null,
      truncated:
        (row.text?.length || 0) > limit || (row.text_en?.length || 0) > limit,
    },
  };
}

export async function mcpSearch(
  query: string,
  scopes: string[],
  offset: number,
  options: SearchOptions,
) {
  if (options.mcpHadithReference) {
    // Apply the exact report restriction before pagination, even for common search terms.
    const [alias, number] = options.mcpHadithReference.split(":");
    const source = sources.sharh;
    const terms = normalize(query).trim().split(/\s+/u);
    const scoped = !scopes.includes("sharh");
    const matches = await rows(
      `SELECT ${fields.sharh} FROM ${source.from}
      WHERE (${source.where}) AND hb.alias=? AND h.num=?
      ${scoped ? "AND b.alias=?" : ""}
      ORDER BY s.id`,
      [alias, number, ...(scoped ? [scopes[0]] : [])],
    );
    const found = matches.filter((row) => {
      const body = normalize([row.text, row.text_en].join(" "));
      return terms.every((term) => body.includes(term));
    });
    return Object.assign(found.slice(offset, offset + options.resultSize), {
      total: found.length,
    });
  }
  const corpora: Record<string, string> = {
    translations: "translation",
    commentaries: "tafsir",
    quran: "quran",
    hadith: "hadith",
    sirah: "sirah",
    sharh: "sharh",
  };
  const expanded: string[] = bookGroups.expand(
    scopes,
    "hadith",
  );
  const clauses = expanded.map((scope) =>
    Object.hasOwn(corpora, scope)
      ? "corpus = " + JSON.stringify(corpora[scope])
      : "book = " + JSON.stringify(scope),
  );
  const filter = ["(" + clauses.join(" OR ") + ")"];
  if (options.excludeQuranAndTafsir) {
    const isSharh = Object.hasOwn(options, "mcpHadithReference");
    filter.push(isSharh ? 'corpus = "sharh"' : 'corpus IN ["hadith","sirah"]');
  }
  if (options.tafsirAliases?.length)
    filter.push("book IN " + JSON.stringify(options.tafsirAliases));
  const aliases = expanded.filter(alias => runtime.booksByAlias.get(alias)?.type === "hadith");
  const selected = expanded.includes("hadith") ? [] : aliases.length ? aliases : null;
  const hadith = hadithSearchScope(query, selected, filter);
  const { hits } = await scopedSearch("mcp_search", hadith)({
    limit: maxSearchResults,
    attributesToRetrieve: ["id", "sourceId", "url", "book", "corpus", "primaryGrade"],
  });
  const matched = hits.filter((hit) =>
    Object.hasOwn(fields, hit.id.split("_")[0]),
  );
  if (options.sort === "canonical") {
    const ref = (url: string) => url.split("quran:").at(-1)!;
    matched.sort((a, b) =>
      ref(a.url).localeCompare(ref(b.url), "en", { numeric: true }),
    );
  }
  const page = await projectSearchHits(matched.slice(offset, offset + options.resultSize), hadith);
  const data = new Map<string, Record<string, any>>();
  await Promise.all(
    Object.keys(fields).map(async (type) => {
      const group = page.filter((hit) => hit.id.startsWith(type + "_"));
      if (!group.length) return;
      const load = async (ids: string[]) => {
        const items = await records(type, ids);
        if (type === "virtual" || type === "record") {
          const reports = items.filter((row) => row.book_alias !== "quran");
          const hitsById = new Map(group.map(hit => [hit.sourceId, hit]));
          const grades = new Map<string, Record<string, any> | null>();
          for (const row of reports) {
            const grade = hitsById.get(String(row.sourceId))?.primaryGrade;
            if (grade !== undefined) grades.set(String(row.id), grade);
          }
          await decorateHadiths(reports, grades);
          for (const row of reports) {
            const grade = row.primaryGrades[0];
            if (grade)
              Object.assign(row, {
                grade_grade: grade.grade,
                grade_grade_en: grade.grade_en,
                grader_shortName: grade.shortName,
                grader_shortName_en: grade.shortName_en,
              });
          }
        }
        return items;
      };
      const ids = group.map(hit => String(hit.sourceId));
      const items = await load(ids);
      for (const row of items) data.set(type + "_" + row.sourceId, row);
    }),
  );
  const results = page.flatMap((hit) => {
    const row = data.get(hit.id);
    if (!row) return [];
    return [
      {
        ...row,
        url: hit.url,
        ...(row.surah && { ref: `quran:${row.surah}:${row.ayahFrom}` }),
      },
    ];
  });
  return Object.assign(results, { total: matched.length });
}

import { quranSubdivisions } from "./quranSubdivisions.js";
import {
  decorateHadiths,
  headingPath,
  neighboringHeading,
} from "./hadithNavigation.js";
import { HttpError, list, required, rows, type Page } from "../db.js";
import { shared, publicArticle } from "../shared.js";
import { initialize } from "./studyGateway.js";
import {
  bookIntro,
  publicPosts,
  published,
  postPath,
  sharhJoin,
  tafsirSlug,
} from "./sources.js";

const bookFields =
  "b.id,b.alias,b.type,b.virtual,b.lang,b.shortName,b.shortName_en,b.name,b.name_en,b.authorShortName,b.authorShortName_en,b.properties,b.content_lastmod";
const headingFields =
  "t.id,t.level,t.ordinal,t.h1,t.h2,t.h3,t.title,t.title_en,t.intro,t.intro_en,t.start,t.end,t.count";
const textFields =
  "h.id,h.num,h.part,h.likes,h.commented,h.numInChapter,h.h1,h.h2,h.h3,h.ordinal,h.title,h.title_en,h.chain,h.chain_en,h.body,h.body_en,h.body_indopak,h.body_warsh,h.footnote,h.footnote_en,h.gradeId,h.gradeText";
const passageFields =
  "c.id,c.surah,c.ayahFrom,c.ayahTo,c.passageNum,c.text,c.text_en,c.text_ur,c.footnotes,c.footnotes_en,c.footnotes_ur";
const visible = "(b.hidden=0 OR b.type='sharh')";
export function catalog(page: Page, type?: string) {
  return list(
    `SELECT ${bookFields} FROM books b WHERE ${visible} ${type ? "AND b.type=?" : ""} ORDER BY b.ordinal,b.id`,
    type ? [type] : [],
    page,
  );
}
async function book(alias: string, role?: string) {
  const predicates = [visible],
    args: string[] = [];
  if (role === "tafsir") {
    predicates.push(`(b.alias=? OR ${tafsirSlug}=?)`);
    args.push(alias, alias);
  } else {
    predicates.push("b.alias=?");
    args.push(alias);
  }
  if (role === "tafsir" || role === "trans") {
    predicates.push(
      "b.type IN ('trans','tafsir') AND (b.type=? OR JSON_CONTAINS(b.properties,JSON_QUOTE(?),'$.quran.display_as') OR JSON_CONTAINS(b.properties,JSON_QUOTE(?),'$.quran.display_as'))",
    );
    args.push(role, role, role === "trans" ? "translation" : role);
  }
  if (role === "sharh") predicates.push("b.type='sharh'");
  return required(
    (
      await rows(
        `SELECT ${bookFields} FROM books b WHERE ${predicates.join(" AND ")} ORDER BY (b.alias=?) DESC,b.ordinal,b.id LIMIT 1`,
        [...args, alias],
      )
    )[0],
  );
}
export async function mushaf(number: string) {
  if (!/^\d+$/.test(number) || +number < 1 || +number > 604)
    throw new HttpError(416, "Mushaf page outside 1–604");
  const lines = await rows(
    "SELECT line_number,line_type,is_centered,first_word_id,last_word_id,surah_number FROM quran_mushaf_pages WHERE page_number=? ORDER BY line_number",
    [number],
  );
  required(lines[0]);
  const words = await rows(
    `SELECT w.*,c.text,c.text_alt,c.meaning_en,c.lemma,c.root FROM quran_mushaf_pages l JOIN quran_mushaf_words w
    ON w.global_word_id BETWEEN l.first_word_id AND l.last_word_id LEFT JOIN quran_corpus_words c ON c.id=w.corpus_word_id
    WHERE l.page_number=? ORDER BY w.global_word_id`,
    [number],
  );
  return { page: +number, lines, words };
}
async function passage(
  s: string,
  start: string,
  end: string,
  page: Page,
  alias?: string,
  role?: string,
) {
  if (+s < 1 || +s > 114 || +start > +end || (+start === 0 && +s !== 1))
    throw new HttpError(416, "Invalid Quran range");
  const meta = required(
    (
      await rows(
        "SELECT t.surah_ayahs n FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.level=1 AND t.h1=? LIMIT 1",
        [s],
      )
    )[0],
  );
  if (+end > Number(meta.n)) throw new HttpError(416, "Ayah outside surah");
  if (alias || role === "compare") {
    const selected = alias ? await book(alias, role) : null;
    const result = await list(
      `SELECT ${passageFields},b.alias,b.lang FROM hadiths_commentary c JOIN books b ON b.id=c.bookId
      WHERE b.hidden=0 AND ${selected ? "c.bookId=?" : "(b.type='trans' OR JSON_CONTAINS(b.properties,JSON_QUOTE('translation'),'$.quran.display_as') OR JSON_CONTAINS(b.properties,JSON_QUOTE('trans'),'$.quran.display_as'))"}
      AND c.surah=? AND c.ayahFrom<=? AND c.ayahTo>=? ORDER BY b.ordinal,c.ayahFrom,c.passageNum,c.id`,
      [...(selected ? [selected.id] : []), s, end, start],
      page,
    );
    return { book: selected, ...result };
  }
  const verses = await list(
    `SELECT ${textFields} FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.alias='quran' AND h.h1=?
    AND h.numInChapter BETWEEN ? AND ? ORDER BY h.numInChapter,h.ordinal,h.id`,
    [s, start, end],
    page,
  );
  return { ...verses, lastAyah: Number(meta.n) };
}
async function hadith(alias: string, num: string) {
  const owner = await book(alias);
  const item = required(
    (
      await rows(
        owner.virtual
          ? `SELECT ${textFields},v.num0 viewNum0,v.h1 viewH1,v.h2 viewH2,v.h3 viewH3,v.num displayNumber,v.id virtualId,v.note,v.note_en,v.ordinal displayOrdinal FROM hadiths_virtual v
     JOIN hadiths h ON h.id=v.hadithId WHERE v.bookId=? AND v.num=? ORDER BY v.ordinal,v.id LIMIT 1`
          : `SELECT ${textFields},h.num displayNumber FROM hadiths h WHERE h.bookId=? AND h.num=? ORDER BY h.ordinal,h.id LIMIT 1`,
        [owner.id, num],
      )
    )[0],
  );
  const [grades, legacyGrades, narrators, sharh] = await Promise.all([
    rows(
      "SELECT grader,grader_en,grade,grade_en,source_name,source_url FROM hdith_hadith_grades WHERE hadith_id=? ORDER BY ordinal,id",
      [item.id],
    ),
    rows(
      "SELECT g.grade,g.grade_en,r.shortName,r.shortName_en,hg.comment FROM hadiths_grades hg JOIN grades g ON g.id=hg.gradeId LEFT JOIN graders r ON r.id=hg.graderId WHERE hg.hadithId=? ORDER BY hg.id",
      [item.id],
    ),
    rows(
      "SELECT n.id,n.name,n.fullname,n.reliability,n.death_text,n.generation_name,n.name_tashkil,n.source_url,hn.ordinal,hn.formula FROM hdith_hadith_narrators hn JOIN hdith_narrators n ON n.id=hn.narrator_id WHERE hn.hadith_id=? ORDER BY hn.ordinal",
      [item.id],
    ),
    rows(
      `SELECT DISTINCT b.alias,b.shortName,b.shortName_en,b.authorShortName_en,CONCAT('/sharh/',b.alias,'/',parent.alias,':',h.num) href
       FROM hdith_hadith_sharh s ${sharhJoin} JOIN hadiths h ON h.id=s.hadith_id JOIN books parent ON parent.id=h.bookId WHERE s.hadith_id=?`,
      [item.id],
    ),
  ]);
  const table = owner.virtual ? "hadiths_virtual" : "hadiths";
  const ordinal = item.displayOrdinal ?? item.ordinal;
  const id = item.virtualId ?? item.id;
  async function neighbor(forward: boolean) {
    const op = forward ? ">" : "<",
      order = forward ? "ASC" : "DESC";
    const [row] = owner.virtual
      ? await rows(
          `SELECT num FROM hadiths_virtual WHERE bookId=? AND (num0,ordinal,id) ${op} (?,?,?) ORDER BY num0 ${order},ordinal ${order},id ${order} LIMIT 1`,
          [owner.id, item.viewNum0, ordinal, id],
        )
      : await rows(
          `SELECT num FROM ${table} WHERE bookId=? AND (ordinal ${op} ? OR (ordinal=? AND id ${op} ?))
       ORDER BY ordinal ${order},id ${order} LIMIT 1`,
          [owner.id, ordinal, ordinal, id],
        );
    return row
      ? "/" +
          encodeURIComponent(owner.alias) +
          ":" +
          encodeURIComponent(row.num)
      : null;
  }
  const [previous, next] = await Promise.all([neighbor(false), neighbor(true)]);
  if (owner.type !== "hadith")
    return {
      book: owner,
      item,
      grades,
      legacyGrades,
      narrators,
      sharh,
      previous,
      next,
    };
  const [also, similar, context, explanations, metadata] = await Promise.all([
    rows(
      "SELECT b.alias,b.shortName_en,v.num FROM hadiths_virtual v JOIN books b ON b.id=v.bookId WHERE v.hadithId=? AND b.hidden=0 ORDER BY b.ordinal,v.ordinal",
      [item.id],
    ),
    rows(
      `WITH direct AS (
        SELECT hadithId2 id FROM hadiths_sim WHERE hadithId1=?
        UNION SELECT hadithId1 FROM hadiths_sim WHERE hadithId2=?
        UNION SELECT hadithId2 FROM hadiths_sim_candidates WHERE hadithId1=? AND rating>=0.6
        UNION SELECT hadithId1 FROM hadiths_sim_candidates WHERE hadithId2=? AND rating>=0.6
        UNION SELECT h.id FROM hadiths h WHERE h.part=? AND NOT EXISTS (SELECT 1 FROM hadiths_sim_suppressed s WHERE (s.hadithId1=? AND s.hadithId2=h.id) OR (s.hadithId2=? AND s.hadithId1=h.id))
       ) SELECT ${textFields},b.alias,b.shortName,b.shortName_en,CONCAT(b.alias,':',h.num) internal_ref FROM direct d JOIN hadiths h ON h.id=d.id JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND h.id<>? ORDER BY b.ordinal,h.ordinal,h.id`,
      [
        item.id,
        item.id,
        item.id,
        item.id,
        item.part && String(item.part).trim().toLowerCase() !== "null"
          ? item.part
          : null,
        item.id,
        item.id,
        item.id,
      ],
    ),
    rows(
      "SELECT level,h1,h2,h3,title,title_en FROM toc WHERE bookId=? AND h1=? AND (level=1 OR (level=2 AND h2=?)) ORDER BY level",
      [owner.id, item.viewH1 ?? item.h1, item.viewH2 ?? item.h2],
    ),
    rows(
      `SELECT s.id,b.alias,b.shortName_en,b.shortName,s.text,s.text_en,s.page_num FROM hdith_hadith_sharh s ${sharhJoin} WHERE s.hadith_id=? ORDER BY s.ordinal,s.id`,
      [item.id],
    ),
    rows(
      "SELECT gharib_json,source_isnad_html FROM hdith_hadith_metadata WHERE hadith_id=?",
      [item.id],
    ),
  ]);
  await decorateHadiths([item, ...similar]);
  return {
    book: owner,
    item,
    grades,
    legacyGrades,
    narrators,
    sharh,
    previous,
    next,
    also,
    similar,
    context: context.map((h) => ({ ...h, href: headingPath(alias, h) })),
    explanations,
    definitions:
      typeof metadata[0]?.gharib_json === "string"
        ? JSON.parse(metadata[0].gharib_json)
        : metadata[0]?.gharib_json || [],
    isnad: metadata[0]?.source_isnad_html,
  };
}
async function contents(
  alias: string,
  parts: string[],
  page: Page,
  role?: string,
) {
  const owner = await book(alias, role);
  if (parts[0] === "introduction") {
    const result = await list(
      `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND ${bookIntro}
      AND (COALESCE(t.intro,'')<>'' OR COALESCE(t.intro_en,'')<>'') ORDER BY t.h2,t.ordinal,t.id`,
      [owner.id],
      page,
    );
    if (!result.items.length && !page.offset)
      throw new HttpError(404, "No authored introduction");
    return { book: owner, ...result };
  }
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p)))
    throw new HttpError(404, "Unknown heading");
  if (role === "trans" || role === "tafsir") {
    // The chapter/section numbers are Quran Study headings. A commentary
    // book may have authored introductions without having a parallel TOC.
    const quran = await book("quran");
    const chapterIntro = parts.length
      ? (
          await rows(
            `SELECT ${headingFields} FROM toc t
      WHERE t.bookId=? AND t.level=1 AND t.h1=? ORDER BY t.ordinal,t.id LIMIT 1`,
            [owner.id, parts[0]],
          )
        )[0]
      : null;
    if (!parts.length)
      return {
        book: owner,
        headings: await list(
          `SELECT ${headingFields} FROM toc t
      WHERE t.bookId=? AND t.level=1 AND t.quran_subdivision IS NULL ORDER BY t.ordinal,t.id`,
          [quran.id],
          page,
        ),
      };
    const selected = required(
      (
        await rows(
          `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND t.level=?
      AND t.quran_subdivision IS NULL AND ${parts.map((_, i) => "t.h" + (i + 1) + "=?").join(" AND ")} ORDER BY t.ordinal,t.id LIMIT 1`,
          [quran.id, parts.length, ...parts],
        )
      )[0],
    );
    const start = String(selected.start).split(":"),
      end = String(selected.end).split(":");
    return {
      book: owner,
      heading: selected,
      chapterIntroduction: chapterIntro ?? null,
      passage: await passage(
        parts[0],
        start[1] || "1",
        end[1] || String(selected.count),
        page,
        alias,
        role,
      ),
    };
  }
  const where = [
    "t.bookId=?",
    "t.quran_subdivision IS NULL",
    ...parts.map((_, i) => "t.h" + (i + 1) + "=?"),
  ].join(" AND ");
  const args = [owner.id, ...parts];
  const heading = parts.length
    ? required(
        (
          await rows(
            `SELECT ${headingFields} FROM toc t WHERE ${where} AND t.level=? ORDER BY t.ordinal,t.id LIMIT 1`,
            [...args, parts.length],
          )
        )[0],
      )
    : null;
  const headings = await list(
    `SELECT ${headingFields} FROM toc t WHERE ${where} AND t.level=? ORDER BY t.ordinal,t.id`,
    [...args, parts.length + 1],
    page,
  );
  if (!heading) {
    const introductions = await list(
      `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND ${bookIntro}
       AND (COALESCE(t.intro,'')<>'' OR COALESCE(t.intro_en,'')<>'')
       ORDER BY t.h2,t.ordinal,t.id`,
      [owner.id],
      { offset: 0, size: 1 },
    );
    const details =
      owner.type === "hadith"
        ? (
            await rows(
              `SELECT b.title,b.title_en,b.author,b.author_en,b.size,b.death,b.publisher,b.published_year,b.description,b.aqidah,(SELECT COUNT(*) FROM ${owner.virtual ? "hadiths_virtual" : "hadiths"} h WHERE h.bookId=b.id) total FROM books b WHERE b.id=?`,
              [owner.id],
            )
          )[0]
        : {};
    return {
      book: { ...owner, ...details },
      headings,
      introduction: introductions.items[0] ?? null,
    };
  }
  const table = owner.virtual ? "hadiths_virtual" : "hadiths";
  const items = await list(
    `SELECT ${textFields}${owner.virtual ? ",t.num displayNumber,t.id virtualId,t.note,t.note_en" : ""} FROM ${table} t
    JOIN hadiths h ON h.id=t.${owner.virtual ? "hadithId" : "id"} WHERE ${where.replace(" AND t.quran_subdivision IS NULL", "")} ORDER BY ${owner.virtual ? "t.num0," : parts.length >= 2 ? "t.numInChapter," : ""}t.ordinal,t.id`,
    args,
    page,
  );
  if (owner.type === "hadith") {
    await decorateHadiths(items.items);
    const [previousHeading, nextHeading] = await Promise.all(
      [false, true].map((f) => neighboringHeading(owner.id, alias, heading, f)),
    );
    const chapter =
      parts.length === 1
        ? heading
        : (
            await rows(
              `SELECT ${headingFields} FROM toc t WHERE bookId=? AND level=1 AND h1=? LIMIT 1`,
              [owner.id, heading.h1],
            )
          )[0];
    const url = headingPath(alias, heading);
    return {
      book: owner,
      heading,
      chapter,
      headings,
      ...items,
      canonical:
        parts.length === 1 && headings.items.length
          ? headingPath(alias, headings.items[0])
          : null,
      previous: page.offset
        ? url + "?o=" + Math.max(0, page.offset - page.size)
        : previousHeading,
      next:
        items.nextOffset != null ? url + "?o=" + items.nextOffset : nextHeading,
    };
  }
  return { book: owner, heading, headings, ...items };
}
export async function sharhOutline(alias: string, sourceAlias?: string) {
  await initialize();
  const owner = await book(alias, "sharh");
  const works = shared("./lib/Sharh");
  const coveredBooks = await works.coveredBooks(owner) as { id: number; alias: string }[];
  const source = sourceAlias ? required(coveredBooks.find(b => b.alias === sourceAlias)) : coveredBooks[0];
  const chapters = source ? await works.sourceContents(owner, source) : [];
  return { book: owner, coveredBooks, source, chapters };
}

async function sharh(
  alias: string,
  parts: string[],
  page: Page,
  sourceBook?: string,
) {
  const owner = await book(alias, "sharh");
  if (!parts.length) {
    await initialize();
    const covered = (await shared("./lib/Sharh").coveredBooks(owner)) as {
      id: number;
      alias: string;
    }[];
    const source = sourceBook
      ? required(covered.find((b) => b.alias === sourceBook))
      : covered[0];
    if (!source)
      return { book: owner, coveredBooks: [], items: [], nextOffset: null };
    const headings = await list(
      `SELECT ${headingFields} FROM toc t WHERE t.bookId=? ORDER BY t.ordinal,t.id`,
      [source.id],
      page,
    );
    const ids = headings.items.map((t) => t.id);
    if (ids.length) {
      const slots = ids.map(() => "?").join(",");
      const links = await rows(
        `SELECT s.toc_id tocId,CONCAT('/sharh/',b.alias,'/heading/',s.id) url,s.id,0 priority
        FROM hdith_toc_sharh s ${sharhJoin} WHERE b.id=? AND s.toc_id IN (${slots})
        UNION ALL SELECT COALESCE(v.tocId,h.tocId),CONCAT('/sharh/',b.alias,'/',hb.alias,':',h.num),s.id,1
        FROM hdith_hadith_sharh s ${sharhJoin} JOIN hadiths h ON h.id=s.hadith_id JOIN books hb ON hb.id=h.bookId
        LEFT JOIN hdith_virtual_sharh_links vl ON vl.sharh_id=s.id LEFT JOIN hadiths_virtual v ON v.id=vl.virtual_id
        WHERE b.id=? AND COALESCE(v.bookId,h.bookId)=? AND COALESCE(v.tocId,h.tocId) IN (${slots})
        ORDER BY priority,id`,
        [owner.id, ...ids, owner.id, source.id, ...ids],
      );
      for (const t of headings.items)
        t.href = links.find((link) => link.tocId === t.id)?.url ?? null;
    }
    return { book: owner, coveredBooks: covered, source, ...headings };
  }
  const heading = parts[0] === "heading";
  const table = heading ? "hdith_toc_sharh" : "hdith_hadith_sharh";
  const ref = parts[0]?.match(/^([^:]+):(.+)$/);
  if (
    parts.length &&
    !(heading && parts.length === 2 && /^\d+$/.test(parts[1])) &&
    !(ref && parts.length === 1)
  )
    throw new HttpError(404, "Unknown Sharh reference");
  const condition = heading
    ? " AND s.id=?"
    : ref
      ? " AND hb.alias=? AND h.num=?"
      : "";
  const result = await list(
    `SELECT s.id,s.ordinal,s.title,s.title_en,s.page_num,s.source_url,${parts.length ? "s.text,s.text_en," : ""}
    hb.alias parentBook,h.id parentId${heading ? "" : ",h.num parentNumber"} FROM ${table} s ${sharhJoin}
    JOIN ${heading ? "toc" : "hadiths"} h ON h.id=s.${heading ? "toc" : "hadith"}_id JOIN books hb ON hb.id=h.bookId
    WHERE b.id=? ${condition} ORDER BY ${parts.length ? "COALESCE(s.ordinal,65535)," : ""}s.id`,
    [owner.id, ...(heading ? [parts[1]] : ref ? [ref[1], ref[2]] : [])],
    page,
  );
  if (parts.length && !result.items.length && !page.offset)
    throw new HttpError(404, "Sharh passage not found");
  return { book: owner, ...result };
}
export async function reader(
  parts: string[],
  page: Page,
  sourceBook?: string,
): Promise<unknown> {
  const [first, second, ...rest] = parts;
  if (!first || (first === "books" && !second)) return catalog(page);
  if (first === "sharh")
    return second
      ? sharh(second, rest, page, sourceBook)
      : catalog(page, "sharh");
  if (first === "quran" && second === "page" && rest.length === 1)
    return mushaf(rest[0]);
  const tafsir = first === "quran" && second === "tafsir",
    compare = first === "quran" && second === "translations";
  if ((tafsir || compare) && !rest.length)
    return catalog(page, tafsir ? "tafsir" : "trans");
  const ref = parts.at(-1)?.match(/^(?:quran|passage):(\d+):(\d+)(?:-(\d+))?$/);
  async function tafsirEntry(surah:string,ayah:string) {
    const result=await passage(surah,ayah,ayah,page,rest[0],"tafsir");
    const entries=result.items;
    if(!entries.length)return result;
    const start=Math.min(...entries.map(e=>Number(e.ayahFrom)));
    const end=Math.max(...entries.map(e=>Number(e.ayahTo)));
    const target="/quran/tafsir/"+encodeURIComponent(rest[0])+"/quran:"+surah+":"+start+(end>start?"-"+end:"");
    return {...result,canonicalHref:target,focus:Number(ayah)!==start?surah+":"+ayah:undefined};
  }
  if(tafsir && ref && parts.length===4) {
    // Validate the complete requested range before resolving its first authored entry.
    if(ref[3] && ref[3]!==ref[2]) await passage(ref[1],ref[2],ref[3],page,rest[0],"tafsir");
    return tafsirEntry(ref[1],ref[2]);
  }
  if (
    ref &&
    (parts.length === 1 ||
      (first === "quran" &&
        ((tafsir && parts.length === 4) || (!tafsir && parts.length === 3))))
  )
    return passage(
      ref[1],
      ref[2],
      ref[3] || ref[2],
      page,
      tafsir ? rest[0] : compare ? undefined : second,
      tafsir ? "tafsir" : compare ? "compare" : "trans",
    );
  if (compare && rest.length === 2 && rest.every((p) => /^\d+$/.test(p)))
    return passage(rest[0], rest[1], rest[1], page, undefined, "compare");
  const division = parts.at(-2);
  const divisionNumber = parts.at(-1);
  if (first === "quran" && (division === "juz" || division === "manzil") &&
      divisionNumber && /^\d+$/.test(divisionNumber) &&
      (parts.length === 3 || (!tafsir && !compare && parts.length === 4) || (tafsir && parts.length === 5))) {
    const entry = required((await quranSubdivisions()).find(r=>r.kind===division && Number(r.number)===Number(divisionNumber)));
    const [surah, ayah] = String(entry.start).split(":");
    if(tafsir && division==="manzil")return {canonicalHref:"/quran/tafsir/"+encodeURIComponent(rest[0])+"/"+surah};
    const section=required((await rows(`SELECT h2 FROM toc WHERE bookId=(SELECT id FROM books WHERE alias='quran') AND level=2 AND quran_subdivision IS NULL AND h1=? AND CAST(SUBSTRING_INDEX(start,':',-1) AS UNSIGNED)<=? AND CAST(SUBSTRING_INDEX(end,':',-1) AS UNSIGNED)>=? ORDER BY ordinal LIMIT 1`,[surah,ayah,ayah]))[0]);
    if(tafsir)return tafsirEntry(surah,String(Number(section.h2)));
    if(parts.length===4)await book(second,"trans");
    return {canonicalHref:"/quran/"+(parts.length===4?encodeURIComponent(second)+"/":"")+surah+"/"+Number(section.h2)};
  }
  if(tafsir && rest.length===2 && /^\d+$/.test(rest[1])){
    const owner=await book(rest[0],"tafsir");
    const first=required((await rows("SELECT ayahFrom FROM hadiths_commentary WHERE bookId=? AND surah=? ORDER BY ayahFrom,passageNum,id LIMIT 1",[owner.id,rest[1]]))[0]);
    return tafsirEntry(rest[1],String(first.ayahFrom));
  }
  if (tafsir && rest.length === 3 && rest.slice(1).every(p => /^\d+$/.test(p)))
    return tafsirEntry(rest[1], rest[2]);
  if (tafsir) return contents(rest[0], rest.slice(1), page, "tafsir");
  if (
    first === "quran" &&
    second !== "introduction" &&
    second &&
    !/^\d+$/.test(second)
  )
    return contents(second, rest, page, "trans");
  const record = first.match(/^([^:]+):(.+)$/);
  if (record && parts.length === 1) return hadith(record[1], record[2]);
  return contents(first, parts.slice(1), page);
}
export async function articles(
  slug: string | undefined,
  page: Page,
  byGuid = false,
) {
  const result = await list(
    `SELECT p.id,p.guid,p.public_title title,p.public_subtitle subtitle,p.public_category category,
    ${slug ? "p.public_markdown markdown," : ""}p.published_at,${postPath} url
    FROM ${publicPosts} WHERE ${published} AND (l.slug IS NOT NULL OR EXISTS (SELECT 1 FROM community_blog_posts featured WHERE featured.post_id=p.id)) ${slug ? (byGuid ? "AND p.guid=?" : "AND l.slug=?") : ""}
    ORDER BY p.published_at DESC,p.id DESC`,
    slug ? [slug] : [],
    page,
  );
  if (!slug) return result;
  const { markdown, ...post } = required(result.items[0]);
  return { ...post, html: publicArticle(markdown).html };
}

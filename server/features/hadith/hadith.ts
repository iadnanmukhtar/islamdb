import { entryTable, placementFields, placementJoin } from "./entries.js";
import { confirmedSimilar } from "./confirmedSimilar.js";
import { attachCanonicalPaths } from "../library/canonicalHadithLocation.js";
import { renderHadith, renderPassageFields } from "../reader/renderedPassages.js";
import type { VirtualReference } from "./services/HadithVirtualReferences.js";
import hdithMetadata from "./services/HdithMetadata.js";
import hadithVirtualReferences from "./services/HadithVirtualReferences.js";
import utils from "../reader/services/Utils.js";
import { primaryGrade, reportGradeData } from "./gradeIndex.js";
import { initialize } from "../study/studyGateway.js";
import { required, rows } from "../../db.js";
import { attachOriginalSections, decorateHadiths, headingPath } from "./hadithNavigation.js";
import { canonicalVirtualReport, reportSuffix } from "./virtualReport.js";
import { sharhJoin } from "../search/sources.js";
import { book } from "../library/books.js";
import { editorialFields, editorialJoin, sourceBookFields, textFields } from "../reader/fields.js";

export function relatedHadiths(item: { id: number; part?: string }) {
  const confirmed = confirmedSimilar(item.id, item);
  return rows(
      `WITH direct AS (
        ${confirmed.sql}
        UNION SELECT hadithId2,rating,1 FROM hadiths_sim_candidates WHERE hadithId1=? AND rating>=0.6
        UNION SELECT hadithId1,rating,1 FROM hadiths_sim_candidates WHERE hadithId2=? AND rating>=0.6
       ) SELECT ${textFields},h.books,d.similarity,d.similarCandidate,b.alias,b.name,b.name_en,b.shortName,b.shortName_en,CONCAT(b.alias,':',h.num) internal_ref FROM (SELECT id,MAX(rating) similarity,MIN(candidate) similarCandidate FROM direct GROUP BY id) d JOIN hadiths h ON h.id=d.id JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND h.id<>? ORDER BY b.ordinal,h.ordinal,h.id`,
      [...confirmed.args, item.id, item.id, item.id],
    );
}

async function findReport(owner: Awaited<ReturnType<typeof book>>, num: string) {
  const placements = owner.virtual || owner.mixed;
  const numberColumn = placements ? "v.num" : "h.num";
  const select = placements
    ? `SELECT ${textFields},h.books,h.remark,${sourceBookFields},v.num0 viewNum0,v.h1 viewH1,v.h2 viewH2,v.h3 viewH3,${placementFields(owner,"v")},v.ordinal displayOrdinal FROM ${entryTable(owner)} v
       JOIN hadiths h ON h.id=v.hadithId JOIN books source ON source.id=h.bookId ${placementJoin(owner,"v")} WHERE v.bookId=?`
    : `SELECT ${textFields},h.books,h.remark,h.num displayNumber,${editorialFields} FROM hadiths h ${editorialJoin} WHERE h.bookId=?`;
  const order = placements ? "v.ordinal,v.id" : "h.ordinal,h.id";
  let [match] = await rows(
    `${select} AND ${numberColumn}=? ORDER BY ${order} LIMIT 1`,
    [owner.id, num],
  );
  if (!match && owner.type === "hadith" && /^\d+$/.test(num)) {
    [match] = await rows(
      `${select} AND ${numberColumn} LIKE ? AND ${numberColumn} REGEXP ? ORDER BY ${order} LIMIT 1`,
      [owner.id, num + "%", "^" + num + reportSuffix],
    );
  }
  return match;
}

function similarCards(records: Awaited<ReturnType<typeof relatedHadiths>>) {
  return records.map(record => {
    renderHadith(record);
    return { ...record, similarCandidate: Number(record.similarCandidate) === 1 };
  });
}

export async function similarHadithCards(alias: string, num: string) {
  const { parentId, similar } = await loadSimilarHadithCards(alias, num);
  return { parentId, similar };
}

export async function loadSimilarHadithCards(alias: string, num: string) {
  const owner = await book(alias);
  required(owner.type === "hadith" ? owner : null);
  const item = required(await findReport(owner, num));
  return cardsForItem(item, owner.alias);
}

async function cardsForItem(item: Record<string, any>, alias: string) {
  const records = await relatedHadiths({ id: item.id, part: item.part });
  await Promise.all([decorateHadiths(records), attachOriginalSections(records)]);
  return { reference: alias + ":" + item.displayNumber, parentId: item.id, similar: similarCards(records) };
}

export async function hadith(alias: string, num: string, deferSimilar = false) {
  const detail = await loadHadithDetail(alias, num);
  if (deferSimilar || !("similarPath" in detail) || !detail.similarPath) return detail;
  const { similarPath, ...rest } = detail;
  const cards = await similarHadithCards(detail.book.alias, String(detail.item.displayNumber));
  return { ...rest, similar: cards.similar };
}

export async function loadHadithDetail(alias: string, num: string) {
  const owner = await book(alias);
  const match = await findReport(owner, num);
  // Some virtual entries preserve their own Arabic text without a linked source report.
  if (!match && owner.virtual) {
    const [entry] = await rows(`SELECT id virtualId,num displayNumber,num,textActual body,note,note_en,tocId,h1,h2,h3
      FROM hadiths_virtual WHERE bookId=? AND num=? AND hadithId IS NULL AND NULLIF(textActual,'') IS NOT NULL
      ORDER BY ordinal,id LIMIT 1`, [owner.id,num]);
    if (entry) {
      const context = await rows(`SELECT level,h1,h2,h3,h4,title,title_en FROM toc WHERE bookId=? AND h1=? AND (level<4 OR id=?)
        AND (level=1 OR (h2=? AND (level=2 OR h3=?))) ORDER BY level,ordinal`,
        [owner.id,entry.h1,entry.tocId,entry.h2,entry.h3]);
      await attachCanonicalPaths([entry]);
      renderHadith(entry);
      return {book: owner, item:entry, grades:[], opinions:[], legacyGrades:[], narrators:[], sharh:[],
        also:[], similar:[], explanations:[], definitions:[], previous:null, next:null,
        context:context.map(h => ({...h, href: headingPath(alias,h)}))};
    }
  }
  const item = required(match);
  const [gradeData, narrators, sharh] = await Promise.all([
    reportGradeData(item.id, owner.type === "hadith"),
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
  const grades = gradeData.grades;
  const legacyGrades = gradeData.legacy.map(({name, name_en, ...grade}) => grade);
  const table = entryTable(owner);
  const ordinal = item.displayOrdinal ?? item.ordinal;
  const id = item.virtualId ?? item.id;
  async function neighbor(forward: boolean) {
    const op = forward ? ">" : "<",
      order = forward ? "ASC" : "DESC";
    const [row] = owner.virtual
      ? await rows(
          `SELECT v.num FROM hadiths_virtual v WHERE v.bookId=? AND (v.num0,v.ordinal,v.id) ${op} (?,?,?)
            AND ${canonicalVirtualReport("v")} ORDER BY v.num0 ${order},v.ordinal ${order},v.id ${order} LIMIT 1`,
          [owner.id, item.viewNum0, ordinal, id],
        )
      : await rows(
          `SELECT num FROM ${table} entries WHERE bookId=? AND (ordinal ${op} ? OR (ordinal=? AND id ${op} ?))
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
  await initialize();
  const metadataOwner = hdithMetadata;
  const virtualLookup = {
    id: item.id,
    num: item.displayNumber,
    book_alias: alias,
    virtualReferences: [] as VirtualReference[],
  };
  const [metadata] = await Promise.all([
    metadataOwner.forHadith(item.id, { opinions: gradeData.opinions, includeLinks: false }),
    hadithVirtualReferences.addVirtualReferences([
      virtualLookup,
    ]),
    attachOriginalSections([item], {alias, virtual: owner.virtual}),
  ]);
  await decorateHadiths([item], new Map([[String(item.id), primaryGrade(item.id, gradeData.legacy)]]));
  const primary = legacyGrades[0] || {};
  const opinions = metadataOwner.withPrimaryGrade(metadata?.grades || grades, {
    ...item,
    grade_grade: primary.grade,
    grader_shortName: primary.shortName,
    grade_grade_en: primary.grade_en,
    grader_shortName_en: primary.shortName_en,
  });
  const placements = virtualLookup.virtualReferences.map(ref => ({
    virtualId: ref.virtualId,
    alias: ref.book_alias,
    name: ref.book_name, name_en: ref.book_name_en,
    shortName: ref.book_shortName, shortName_en: ref.book_shortName_en,
    num: ref.num,
    href: "/" + ref.referencePath,
    originalSections: [] as Record<string, unknown>[],
  }));
  await Promise.all([
    attachCanonicalPaths(placements),
    attachOriginalSections(placements, {virtual: true}),
  ]);
  // Parallel references have always exposed the closest heading first.
  const also = placements.map(({originalSections, ...ref}) => ({...ref, context: originalSections.reverse()}));
  const explanations = (metadata?.sharh || []).map(
    (entry: Record<string, any>) => {
      const source = entry.sharh_book;
      const href =
        sharh.find((row) => row.alias === source?.alias)?.href ||
        entry.full_page_url;
      return {
        id: entry.id,
        alias: source?.alias,
        sourceBookId: source?.id,
        authorShortName_en: source?.authorShortName_en,
        authorShortName: source?.authorShortName,
        href,
        shortName: source
          ? utils.sharhArabicDisplayName(source)
          : entry.title,
        shortName_en: source
          ? utils.sharhDisplayName(source)
          : entry.title_en,
        text: entry.text,
        text_en: entry.text_en,
        page_num: entry.page_num,
      };
    },
  );
  renderHadith(item);
  for (const entry of explanations) renderPassageFields(entry, ["text"]);
  return {
    book: owner,
    item,
    grades,
    opinions,
    legacyGrades,
    narrators: metadata?.narrators || narrators,
    sharh,
    previous,
    next,
    also,
    similar: [],
    similarPath: "/reader/hadith/" + encodeURIComponent(alias) + "/similar/" + encodeURIComponent(String(item.displayNumber)),
    context: item.originalSections,
    explanations,
    definitions: metadata?.gharib || [],
    isnad: metadata?.sourceIsnadHtml,
  };
}

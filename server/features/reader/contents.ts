import { canonicalCode } from "../../../shared/hadith-toc/paths.js";
import { introductionPath } from "../../../shared/book-path.js";
import { publicDescription } from "../quran/translationAccess.js";
import { attachHadithExplanations, attachHeadingExplanations } from "../sharh/readerExplanations.js";
import { renderHadith, renderPassageFields } from "./renderedPassages.js";
import { HttpError, list, required, rows, type Page } from "../../db.js";
import { hadithOutline, chapterRedirectId, decorateHadiths, headingPath, neighboringHeading } from "../hadith/hadithNavigation.js";
import { historySequence, adjacentHistoryChapter } from "../hadith/historySequence.js";
import { canonicalReaderHeadings, selectCanonicalHeadings } from "../library/canonicalHadithToc.js";
import { authoredIntroduction, readingHeading } from "../search/sources.js";
import { book } from "../library/books.js";
import { entryTable, placementFields, placementJoin } from "../hadith/entries.js";
import { editorialFields, editorialJoin, headingFields, sourceBookFields, textFields } from "./fields.js";
import { passage } from "../quran/passages.js";
import { passageHeading, quranHeadingOrder } from "../quran/studyOutline.js";
import { tafsirIntroduction } from "../quran/tafsirContents.js";
import { introductionHref, introductionTitles, numberArticles } from "../library/introductions.js";

const bookDetails = "b.title,b.title_en,b.author,b.author_en,b.size,b.death,b.publisher,b.published_year,b.description,b.aqidah";

export async function contents(
  alias: string,
  parts: string[],
  page: Page,
  role?: string,
) {
  const owner = await book(alias, role);
  return loadContents(owner, alias, parts, page, role);
}

async function loadContents(owner: Awaited<ReturnType<typeof book>>, alias: string, parts: string[], page: Page, role?: string) {
  if (parts[0] === "introduction") {
    const article = parts[1];
    if (parts.length > 2 || (article !== undefined && !/^[1-9]\d*$/.test(article)))
      throw new HttpError(404, "Unknown introduction article");
    const titles = article ? await introductionTitles(owner.id) : undefined;
    const target = titles && required(titles[Number(article) - 1]);
    const result = await list(
      `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND ${authoredIntroduction}
       ${target ? "AND t.id=?" : ""} ORDER BY t.h2,t.ordinal,t.id`,
      target ? [owner.id, target.id] : [owner.id],
      article ? {...page, offset: 0, size: 1} : page,
    );
    if (!result.items.length && (article || !page.offset))
      throw new HttpError(404, "No authored introduction");
    result.items = numberArticles(result.items, target ? target.h2 - 1 : page.offset);
    const introduction = role === "tafsir" ? await tafsirIntroduction(alias) : undefined;
    if (introduction || ["hadith","sharh","quran"].includes(owner.type))
      for (const row of result.items) renderPassageFields(row, ["intro"]);
    if (owner.type === "hadith") await attachHeadingExplanations(result.items);
    return { book: owner, ...result,
      ...(titles && { articleTitles: titles }),
      ...(introduction && { tafsirIntroduction: introduction, next: introduction.first?.href }),
    };
  }
  // Native headings own bare H1–H3. Only the Index and four-part paths
  // are unambiguous without the explicit canonical namespace.
  const scoped = parts[0] === "canonical";
  if (!role && owner.type === "hadith" && parts.length &&
      (scoped || owner.alias === "index" || parts.length === 4)) {
    const code = required(canonicalCode(scoped ? parts.slice(1) : parts));
    const headings = await canonicalReaderHeadings(owner);
    return {canonicalHref: required(headings.find(h => h.code === code)).href};
  }
  const nativeBook = !role && ["hadith", "sirah"].includes(owner.type) && owner.alias !== "index";
  const original = nativeBook && parts[0] === "original" && parts.length === 5;
  if (original) parts = parts.slice(1);
  if ((!original && parts.length > 3) || parts.some((p) => !/^\d+(\.\d+)?$/.test(p)))
    throw new HttpError(404, "Unknown heading");
  if (role === "trans" || role === "tafsir") {
    // The chapter/section numbers are Quran Study headings. A commentary
    // book may have authored introductions without having a parallel TOC.
    const quran = await book("quran");
    if (!parts.length) {
      const [details] = await rows(`SELECT ${bookDetails},b.source FROM books b WHERE b.id=?`, [owner.id]);
      const introductions = await introductionTitles(owner.id);
      return {
        book: { ...owner, ...details, description: publicDescription(details.description), type: role },
        introductions,
        headings: await list(
          `SELECT ${headingFields} FROM toc t
      WHERE t.bookId=? AND t.level=1 AND t.quran_subdivision IS NULL ORDER BY t.ordinal,t.id`,
          [quran.id],
          page,
        ),
      };
    }
    const [chapterIntro] = await rows(`SELECT ${headingFields} FROM toc t
      WHERE t.bookId=? AND t.level=1 AND t.h1=? ORDER BY t.ordinal,t.id LIMIT 1`, [owner.id, parts[0]]);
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
  if (owner.alias === "index") {
    const canonicalHeadings = await canonicalReaderHeadings(owner);
    const chapters = selectCanonicalHeadings(canonicalHeadings);
    const [details] = await rows(`SELECT ${bookDetails} FROM books b WHERE b.id=?`, [owner.id]);
    const end = page.offset + page.size;
    return {
      book: {...owner, ...details, total: chapters.reduce((total, h) => total + h.count, 0)},
      headings: {items: chapters.slice(page.offset, end), nextOffset: end < chapters.length ? end : null},
      canonicalHeadings, introductions: [], introduction: null,
    };
  }
  const where = [
    "t.bookId=?",
    "t.quran_subdivision IS NULL",
    ...parts.map((_, i) => "t.h" + (i + 1) + "=?"),
  ].join(" AND ");
  const args = [owner.id, ...parts];
  const chapterZero = owner.type === "hadith" && Number(parts[0]) === 0;
  const articleField = chapterZero && parts.length === 2 ? `,(${authoredIntroduction}) AS bookArticle` : "";
  const heading = parts.length
    ? required(
        (
          await rows(
            `SELECT ${headingFields}${articleField} FROM toc t WHERE ${where} AND t.level=? ORDER BY t.ordinal,t.id LIMIT 1`,
            [...args, parts.length],
          )
        )[0],
      )
    : null;
  // Subsections and topics share their section's paginated reading stream.
  if (nativeBook && heading && heading.level >= 3) {
    const outline = await hadithOutline(alias, parts[0]);
    const target = required(outline.items.find(h => h.id === heading.id));
    const offset = Math.floor((target.itemOffset || 0) / page.size) * page.size;
    const section = headingPath(alias, {...heading, level: 2});
    return {canonicalHref: section + "?o=" + offset + "#heading-" + heading.id};
  }
  // A source link from a commentary can identify an authored article by its
  // section number. Such an article need not have a parent reading chapter.
  if (heading && Number(heading.bookArticle) === 1) {
    const article = required((await introductionTitles(owner.id)).find(row => row.id === heading.id));
    return {canonicalHref: introductionPath("/" + alias, article.h2)};
  }
  const checkIntroduction = chapterZero && parts.length === 1;
  const headingOrder = owner.alias === "quran" ? quranHeadingOrder : "t.ordinal,t.id";
  const headings = await list(
    `SELECT ${headingFields} FROM toc t WHERE ${where} AND t.level=? ${checkIntroduction ? "AND " + readingHeading : ""} ORDER BY ${headingOrder}`,
    [...args, parts.length + 1],
    page,
  );
  if (!heading) {
    const introductions = numberArticles(await rows(
      `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND ${authoredIntroduction}
       ORDER BY t.h2,t.ordinal,t.id`, [owner.id],
    ));
    if (introductions[0] && ["hadith","sharh"].includes(owner.type)) renderPassageFields(introductions[0], ["intro"]);
    const details: Record<string, unknown> = ["hadith", "sirah"].includes(owner.type)
      ? (
          await rows(
            `SELECT ${bookDetails},(SELECT COUNT(*) FROM ${entryTable(owner)} h WHERE h.bookId=b.id) total FROM books b WHERE b.id=?`,
            [owner.id],
          )
        )[0]
      : {};
    return {
      book: { ...owner, ...details },
      headings,
      introduction: introductions[0] ?? null,
      introductions: introductions.map(({ id, h2, title, title_en }) => ({ id, h2, title, title_en })),
    };
  }
  const table = entryTable(owner);
  const placements = owner.virtual || owner.mixed;
  const annotationFields = placements ? sourceBookFields + "," + placementFields(owner,"t") : editorialFields;
  const annotationJoin = placements ? "JOIN books source ON source.id=h.bookId " + placementJoin(owner,"t") : editorialJoin;
  const readingBook = ["hadith", "sirah"].includes(owner.type);
  const sequence = owner.type === "sirah" && parts.length <= 2
    ? await historySequence(owner.id, alias, parts[0])
    : [];
  const current = parts.length === 2
    ? sequence.find(group => group.section === Number(parts[1]))
    : owner.type === "sirah" && page.passage
      ? required(sequence.find(group => group.section === null && group.start === page.passage))
      : sequence[0];
  const chapterOpening = parts.length === 1 && current?.section === null;
  // Quran verses link to their H2 and have a null h3. Narrow the parent
  // passage by the selected subsection's inclusive ayah range.
  const subsection = owner.alias === "quran" && heading.level === 3 && Number(heading.h1) > 0
    ? passageHeading(heading) : undefined;
  const itemConditions = subsection
    ? "t.bookId=? AND t.h1=? AND t.h2=? AND t.numInChapter BETWEEN ? AND ?"
    : where.replace(" AND t.quran_subdivision IS NULL", "") +
      (chapterOpening ? " AND t.tocId=? AND t.ordinal BETWEEN ? AND ?" : "");
  const items = await list(
    `SELECT ${textFields},h.books,h.remark,t.tocId readingHeadingId,t.h2 readingH2,t.h3 readingH3,${annotationFields} FROM ${table} t
    JOIN hadiths h ON h.id=t.${placements ? "hadithId" : "id"} ${annotationJoin} WHERE ${itemConditions} ORDER BY ${owner.virtual ? "t.num0," : parts.length >= 2 ? "t.numInChapter," : ""}t.ordinal,t.id`,
    subsection ? [owner.id, parts[0], parts[1], subsection.start, subsection.end]
      : chapterOpening ? [...args, heading.id, current.firstOrdinal, current.lastOrdinal] : args,
    page,
  );
  if (readingBook) {
    if (
      (page.requestedOffset || page.offset) > 0 &&
      parts.length !== 3 &&
      items.nextOffset == null &&
      (page.requestedOffset ?? page.offset) >= page.offset + items.items.length
    )
      throw new HttpError(416, "This heading has no content at that offset");
    let canonical =
      parts.length === 3 ? headingPath(alias, { ...heading, level: 2 }) : null;
    if (parts.length === 1 && !chapterOpening) {
      const [target] = await rows(
        `SELECT h1,h2,level FROM toc WHERE id=(SELECT ${chapterRedirectId("reader")} FROM toc r WHERE r.id=?)`,
        [heading.id],
      );
      if (target) canonical = headingPath(alias, target);
    }
    if (owner.type === "hadith") {
      await Promise.all([decorateHadiths(items.items), attachHadithExplanations(items.items)]);
      for (const row of items.items) renderHadith(row);
    }
    const index = current ? sequence.indexOf(current) : -1;
    const [previousGroup, nextGroup] = current ? await Promise.all([
      sequence[index - 1] || adjacentHistoryChapter(owner.id, alias, parts[0], false),
      sequence[index + 1] || adjacentHistoryChapter(owner.id, alias, parts[0], true),
    ]) : [];
    const [previousHeading, nextHeading] = current
      ? [previousGroup?.href || null, nextGroup?.href || null]
      : await Promise.all([false, true].map(f =>
          neighboringHeading(owner.id, alias, heading, f, owner.type === "sirah")));
    const chapter =
      parts.length === 1
        ? heading
        : (
            await rows(
              `SELECT ${headingFields},(SELECT MIN(s.h2) FROM toc s WHERE s.bookId=t.bookId AND s.h1=t.h1 AND s.level=2) firstSection FROM toc t WHERE bookId=? AND level=1 AND h1=? LIMIT 1`,
              [owner.id, heading.h1],
            )
          )[0];
    let subheadings: Awaited<ReturnType<typeof rows>> = [];
    if (parts.length === 2) {
      subheadings = await rows(
        `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND t.h1=? AND t.h2=? AND t.level IN (3,4) ORDER BY t.ordinal,t.id`,
        args,
      );
    } else if (parts.length === 1 && !canonical && !chapterOpening) {
      // A chapter whose first section only contains subsections is a readable page
      // of its own. Keep the section and subsection context around each report.
      const pageSections = [
        ...new Set(
          items.items.map((r) => r.readingH2).filter((v) => v != null),
        ),
      ];
      if (pageSections.length)
        subheadings = await rows(
          `SELECT ${headingFields} FROM toc t WHERE t.bookId=? AND t.h1=? AND t.level IN (2,3,4)
         AND t.h2 IN (${pageSections.map(() => "?").join(",")}) ORDER BY t.ordinal,t.id`,
          [...args, ...pageSections],
        );
    }
    const displayed = [chapter, heading, ...subheadings].filter(Boolean);
    if (owner.type === "hadith") {
      for (const row of displayed) renderPassageFields(row, ["intro"]);
      await attachHeadingExplanations(displayed);
    }
    const introduction = !previousHeading || !nextHeading
      ? await introductionHref(owner.id, owner.type, alias)
      : null;
    const url = current?.href || headingPath(alias, heading);
    const offsetLink = (href: string, offset: number) =>
      href + (href.includes("?") ? "&" : "?") + "o=" + offset;
    const previous = page.offset
      ? offsetLink(url, Math.max(0, page.offset - page.size))
      : previousHeading || introduction;
    const next =
      items.nextOffset != null
        ? offsetLink(url, items.nextOffset)
        : nextHeading || introduction;
    let previousStream = previous;
    if (!page.offset && previousGroup) {
      const offset = Math.floor((previousGroup.count - 1) / page.size) * page.size;
      if (offset > 0) previousStream = offsetLink(previousGroup.href, offset);
    } else if (!page.offset && previousHeading) {
      // A previous-section link opens that section at its beginning. Scrolling backward
      // must instead join the last page of that section to the current one.
      const coords = previousHeading.split("/").slice(2);
      const conditions = [
        "bookId=?",
        ...coords.map((_, i) => "h" + (i + 1) + "=?"),
      ];
      if (owner.type === "sirah" && coords.length === 1)
        conditions.push("h2 IS NULL");
      const [count] = await rows(
        `SELECT COUNT(*) total FROM ${table} t WHERE ${conditions.join(" AND ")}`,
        [owner.id, ...coords],
      );
      const lastOffset =
        Math.floor(Math.max(0, Number(count.total) - 1) / page.size) *
        page.size;
      if (lastOffset) previousStream = previousHeading + "?o=" + lastOffset;
    }
    function readingLink(path: string | null) {
      if (!path || !page.explicitLimit || path.endsWith("/introduction"))
        return path;
      return path + (path.includes("?") ? "&" : "?") + "limit=" + page.size;
    }
    function navigationTitle(direction: string, path: string | null) {
      if (!path) return undefined;
      const [chapterNum, sectionNum] = path.split("?")[0].split("/").slice(2);
      if (path === introduction) return "Introduction";
      const ref = sectionNum ? "§" + chapterNum + "." + sectionNum : chapterNum;
      return (
        direction +
        (path.includes("?o=") ? " Page: " : ": ") +
        owner.shortName_en +
        " " +
        ref
      );
    }
    return {
      book: owner,
      heading,
      chapter,
      headings,
      ...items,
      offset: page.offset,
      pageSize: page.size,
      chapterOpening,
      subheadings,
      canonical,
      previous: readingLink(previous),
      previousStream: readingLink(previousStream),
      next: readingLink(next),
      previousTitle: navigationTitle("Prev", previous),
      nextTitle: navigationTitle("Next", next),
    };
  }
  return { book: owner, heading, headings, ...items };
}

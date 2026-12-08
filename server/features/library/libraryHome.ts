import { cachedReader } from "../../http/readerCache.js";
import { searchClient } from "../search/client.js";
import { indexedReaderPart, publishReaderParts, readReaderIndex, startReaderSnapshot } from "../reader/detailIndex.js";
import { queryRequest } from "../../slowQuery.js";
import { renderHadith } from "../reader/renderedPassages.js";
import bookGroups from "./services/BookGroups.js";
import tafsirModule from "../quran/services/Tafsir.js";
import homeArticles from "../community/services/HomeArticles.js";
import { logFailure } from "../../logFailure.js";
import { decorateHadiths, headingPath } from "../hadith/hadithNavigation.js";
import { book } from "./books.js";
import { textFields } from "../reader/fields.js";
import { rows } from "../../db.js";
import { initialize } from "../study/studyGateway.js";

export async function latestHomeArticles() {
  await initialize();
  let articles: Record<string, unknown>[] = [];
  let articlesUnavailable = false;
  try {
    articles = await homeArticles.latest();
  } catch (error) {
    logFailure("Loading homepage articles failed", error);
    articlesUnavailable = true;
  }
  return { articles, articlesUnavailable };
}

export async function libraryShelves(quran: boolean) {
  const books = await rows(
    "SELECT id,alias,type,size,lang,name,name_en,shortName_en,shortName,title,author,author_en,authorShortName,authorShortName_en,published_year,death,properties FROM books WHERE hidden=0 ORDER BY ordinal,id",
  );
  const groups = bookGroups;
  const select = (aliases: string[]) =>
    aliases
      .map((alias) => books.find((b) => b.alias === alias))
      .filter((b) => b !== undefined);
  const shelf = (label: string, items: typeof books) => ({
    label,
    books: items.map((b) => ({
      alias: b.alias,
      name: b.name,
      name_en: b.name_en,
      author: b.authorShortName_en || b.authorShortName,
      ...(!quran && { searchText: [b.alias, b.name_en, b.shortName_en, b.name, b.title, b.shortName, b.authorShortName_en, b.authorShortName, b.author_en, b.author].filter(Boolean).join(" ") }),
      type: b.type,
      size: b.size,
    })),
  });
  if (quran) {
    const tafsir = tafsirModule;
    const trans = books.filter((b) => b.type === "trans"),
      tafsirs: typeof books = tafsir.catalogOrder(
        books.filter((b) => b.type === "tafsir"),
      );
    return {
      shelves: [
        shelf(
          "Translations",
          select(
            groups.modernTranslationAliases(groups.translationGroups(trans)),
          ),
        ),
        shelf("English Tafsirs", tafsir.englishHighlights(tafsirs)),
        shelf(
          "Other",
          tafsirs
            .filter((b) => tafsir.carouselLanguage(b) !== "en")
            .sort((a, b) => a.name_en.localeCompare(b.name_en)),
        ),
      ],
    };
  }
  const hadith = books.filter(
    (b) =>
      b.type === "hadith" ||
      ["ibnhisham", "history", "yqsirah"].includes(b.alias),
  );
  const group = groups.list("hadith", hadith, { membershipOrder: true });
  const members = (id: string): string[] =>
    group.find((g: { id: string }) => g.id === id)?.aliases || [];
  const first = members("beginner-books"),
    twelve = [
      ...members("ninebooks").flatMap((a) =>
        a === "muslim" ? [a, "lulu-marjan"] : [a],
      ),
      "ibnhibban",
      "hakim",
      "daraqutni",
      "mishkat",
    ];
  return {
    groups: group.map(
      (g: { id: string; label: string; aliases: string[] }) => ({
        ...g,
        names: select(g.aliases).map((b) => b.shortName_en || b.name_en),
      }),
    ),
    shelves: [
      shelf("Beginner Books", select(first)),
      shelf("Twelve Books", select(twelve)),
      shelf(
        "Other",
        hadith
          .filter((b) => ![...first, ...twelve].includes(b.alias))
          .sort((a, b) => a.name_en.localeCompare(b.name_en)),
      ),
    ],
  };
}

const reminderSource = `FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0
  AND (b.type='hadith' OR (b.alias='quran' AND h.remark=2)) AND TRIM(h.books)<>''
  AND h.num IS NOT NULL AND TRIM(h.body)<>'' AND TRIM(h.body_en)<>''`;
const reminderFields = `b.alias,b.name,b.name_en,b.shortName_en AS bookName,b.shortName,h.bookId,h.h1,h.h2,h.id,h.gradeId,h.title,h.books,h.remark,h.num,h.likes,h.commented,h.footnote_en,h.footnote,h.title_en,h.chain,h.chain_en,h.body,h.body_en,h.body_ar_alt`;

export async function homeReminderIds() {
  return (await rows("SELECT h.id " + reminderSource + " ORDER BY h.id")).map(row => String(row.id));
}

export async function homeReminderCards(ids: string[]) {
  const cards = await rows(`SELECT ${reminderFields} ${reminderSource} AND h.id IN (${ids.map(() => "?")})`, ids);
  const reports = cards.filter(card => card.remark !== 2);
  if (reports.length) {
    const [headings] = await Promise.all([
      rows(`SELECT bookId,level,h1,h2,h3,title,title_en FROM toc WHERE level IN (1,2) AND (
        ${reports.map(() => "(bookId=? AND h1=? AND (level=1 OR h2=?))").join(" OR ")}) ORDER BY level`,
        reports.flatMap(r => [r.bookId,r.h1,r.h2])),
      decorateHadiths(reports),
    ]);
    for (const report of reports) {
      renderHadith(report);
      report.context = headings.filter(h => h.bookId == report.bookId && h.h1 == report.h1 &&
        (h.level === 1 || h.h2 == report.h2)).map(({bookId, ...h}) => ({...h, href: headingPath(report.alias,h)}));
    }
  }
  return cards;
}

async function sampleHomeId() {
  const [bounds] = await rows("SELECT MIN(id) AS firstId, MAX(id) AS lastId FROM hadiths");
  if (bounds.firstId == null) return;
  const ids = Array.from({length:512}, () => Number(bounds.firstId) +
    Math.floor(Math.random() * (Number(bounds.lastId) - Number(bounds.firstId) + 1)));
  const matches = await rows(`SELECT h.id ${reminderSource} AND h.id IN (${ids.map(() => "?")})`, ids);
  const found = new Set(matches.map(row => Number(row.id)));
  return ids.find(id => found.has(id)) ?? (await rows("SELECT h.id " + reminderSource + " ORDER BY RAND() LIMIT 1"))[0]?.id;
}

// Keep cold homepage requests on the bounded sampler while one worker rebuilds the eligibility list.
let refreshAfter = 0;
let refreshing = false;
function refreshHomeSelection() {
  if (refreshing || Date.now() < refreshAfter) return;
  refreshing = true;
  void (async () => {
    try {
      await searchClient("write", 500).health();
      const stamp = await startReaderSnapshot();
      const ids = await homeReminderIds();
      await publishReaderParts("home", "eligible", stamp, {membership: ids});
    } catch (error) {
      logFailure("Refreshing eligible homepage reminders failed", error);
    } finally {
      refreshAfter = Date.now() + 15 * 60000;
      refreshing = false;
    }
  })();
}

export async function randomReading() {
  const request = queryRequest.getStore();
  const bypass = request?.freshReader || request?.flushKeys || request?.skipReaderIndex;
  const ids = bypass ? undefined :
    await readReaderIndex<string[]>("home", "eligible", "membership");
  if (!ids && !bypass) refreshHomeSelection();
  const selected = ids ? ids[Math.floor(Math.random()*ids.length)] : await sampleHomeId();
  if (selected == null) return null;
  const id = String(selected);
  return cachedReader(["home-card", id], () => indexedReaderPart("home-card", id, "homeCard",
    async () => (await homeReminderCards([id]))[0] ?? null, Boolean));
}

export async function bookReminder(alias: string) {
  const owner = await book(alias);
  if (!["hadith", "sirah"].includes(owner.type)) return {};
  // Virtual collections sample their members, while the reminder cites the original report.
  const members = owner.virtual ? "hadiths_virtual" : "hadiths";
  const identifier = owner.virtual ? "hadithId" : "id";
  const candidates = await indexedReaderPart("book-reminder:" + owner.alias, "eligible", "membership", async () =>
    (await rows(`SELECT ${identifier} id FROM ${members} WHERE bookId=? AND num IS NOT NULL AND num<>''`, [owner.id]))
      .map(row => row.id));
  const id = candidates[Math.floor(Math.random()*candidates.length)];
  if (id == null) return {};
  return indexedReaderPart("book-reminder:" + owner.type, String(id), "projection", () => loadBookReminder(id, owner.type));
}

async function loadBookReminder(id: string, type: string) {
  const [item] = await rows(
    `SELECT ${textFields},h.books,h.remark,b.alias,b.type,b.name,b.name_en,b.shortName,b.shortName_en
     FROM hadiths h JOIN books b ON b.id=h.bookId AND b.hidden=0 WHERE h.id=?`, [id]);
  if (!item) return {};
  const [context] = await Promise.all([
    rows(
      "SELECT level,h1,h2,h3,title,title_en FROM toc WHERE bookId=(SELECT id FROM books WHERE alias=?) AND h1=? AND (level=1 OR (level=2 AND h2=?)) ORDER BY level",
      [item.alias, item.h1, item.h2],
    ),
    type === "hadith" && decorateHadiths([item]),
  ]);
  item.context = context.map((h) => ({
    ...h,
    href: headingPath(item.alias, h),
  }));
  if (type === "hadith") renderHadith(item);
  return { item };
}

import { canonicalHadithEnabled } from "../../../scripts/config.js";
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

export async function libraryHome(quran: boolean) {
  const books = await rows(
    "SELECT id,alias,type,size,lang,name,name_en,shortName_en,shortName,title,author,author_en,authorShortName,authorShortName_en,published_year,death,properties FROM books WHERE hidden=0" + (canonicalHadithEnabled ? "" : " AND alias<>'index'") + " ORDER BY ordinal,id",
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
  await initialize();
  let articles: Record<string, unknown>[] = [];
  let articlesUnavailable = false;
  try {
    articles = await homeArticles.latest();
  } catch (error) {
    logFailure("Loading homepage articles failed", error);
    articlesUnavailable = true;
  }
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
    articles, articlesUnavailable,
  };
}

export async function randomReading() {
  const [bounds] = await rows(
    "SELECT MIN(id) AS firstId, MAX(id) AS lastId FROM hadiths",
  );
  if (bounds.firstId == null) return null;
  const sql = `SELECT b.alias,b.name,b.name_en,b.shortName_en AS bookName,b.shortName,h.bookId,h.h1,h.h2,h.id,h.gradeId,h.title,h.books,h.remark,h.num,h.likes,h.commented,h.footnote_en,h.footnote,h.title_en,h.chain,h.chain_en,h.body,h.body_en,h.body_ar_alt
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND (b.type='hadith' OR (b.alias='quran' AND h.remark=2)) AND TRIM(h.books)<>''
    AND h.num IS NOT NULL AND TRIM(h.body)<>'' AND TRIM(h.body_en)<>''`;
  // Sampling exact primary keys avoids scanning large gaps and favoring their successors.
  const ids = Array.from(
    { length: 512 },
    () =>
      Number(bounds.firstId) +
      Math.floor(
        Math.random() * (Number(bounds.lastId) - Number(bounds.firstId) + 1),
      ),
  );
  const matches = await rows(
    sql + " AND h.id IN (" + ids.map(() => "?").join(",") + ")",
    ids,
  );
  const byId = new Map(matches.map((r) => [Number(r.id), r]));
  const reminder =
    ids.map((id) => byId.get(id)).find(Boolean) ||
    (await rows(sql + " ORDER BY RAND() LIMIT 1"))[0];
  if (reminder && reminder.remark !== 2) {
    const [context] = await Promise.all([
      rows("SELECT level,h1,h2,h3,title,title_en FROM toc WHERE bookId=? AND h1=? AND (level=1 OR (level=2 AND h2=?)) ORDER BY level", [reminder.bookId, reminder.h1, reminder.h2]),
      decorateHadiths([reminder]),
    ]);
    renderHadith(reminder);
    reminder.context = context.map(row => ({ ...row, href: headingPath(reminder.alias, row) }));
  }
  return reminder || null;
}

export async function bookReminder(alias: string) {
  const owner = await book(alias);
  if (!["hadith", "sirah"].includes(owner.type)) return {};
  // Virtual collections sample their members, while the reminder cites the original report.
  const members = owner.virtual ? "hadiths_virtual" : "hadiths";
  const identifier = owner.virtual ? "hadithId" : "id";
  const [item] = await rows(
    `SELECT ${textFields},h.books,h.remark,b.alias,b.type,b.name,b.name_en,b.shortName,b.shortName_en
     FROM (SELECT ${identifier} id FROM ${members} WHERE bookId=? AND num IS NOT NULL AND num<>'' ORDER BY RAND() LIMIT 1) chosen
     JOIN hadiths h ON h.id=chosen.id JOIN books b ON b.id=h.bookId AND b.hidden=0`,
    [owner.id],
  );
  if (!item) return {};
  const [context] = await Promise.all([
    rows(
      "SELECT level,h1,h2,h3,title,title_en FROM toc WHERE bookId=(SELECT id FROM books WHERE alias=?) AND h1=? AND (level=1 OR (level=2 AND h2=?)) ORDER BY level",
      [item.alias, item.h1, item.h2],
    ),
    owner.type === "hadith" && decorateHadiths([item]),
  ]);
  item.context = context.map((h) => ({
    ...h,
    href: headingPath(item.alias, h),
  }));
  if (owner.type === "hadith") renderHadith(item);
  return { item };
}

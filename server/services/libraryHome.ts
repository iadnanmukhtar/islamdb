import { decorateHadiths } from "./hadithNavigation.js";
import { rows } from "../db.js";
import { shared } from "../shared.js";
import { initialize } from "./studyGateway.js";

export async function libraryHome(quran: boolean) {
  const books = await rows(
    "SELECT id,alias,type,lang,name,name_en,shortName_en,authorShortName_en,published_year,death,properties FROM books WHERE hidden=0 ORDER BY ordinal,id",
  );
  const groups = shared("./lib/BookGroups");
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
      author: b.authorShortName_en,
      type: b.type,
    })),
  });
  if (quran) {
    const tafsir = shared("./lib/Tafsir");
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
    articles: await shared("./lib/HomeArticles").latest(),
  };
}

export async function randomReading() {
  const [bounds] = await rows(
    "SELECT MIN(id) AS firstId, MAX(id) AS lastId FROM hadiths",
  );
  if (bounds.firstId == null) return null;
  const sql = `SELECT b.alias,b.shortName_en AS bookName,b.shortName,h.id,h.num,h.likes,h.commented,h.footnote_en,h.footnote,h.title_en,h.chain,h.chain_en,h.body,h.body_en
    FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.hidden=0 AND b.type='hadith'
    AND h.num IS NOT NULL AND TRIM(h.body)<>'' AND TRIM(h.body_en)<>''`;
  // Sampling exact primary keys avoids scanning large gaps and favoring their successors.
  const ids = Array.from(
    { length: 32 },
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
  if (reminder) await decorateHadiths([reminder]);
  return reminder || null;
}

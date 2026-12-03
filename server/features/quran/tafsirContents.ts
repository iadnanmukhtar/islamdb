import tafsirModule from "./services/Tafsir.js";
import commentaryHeadings from "./services/CommentaryHeadings.js";
import { HttpError } from "../../db.js";
import { initialize } from "../study/studyGateway.js";

type Work = Record<string, any>;

export async function tafsirContents(alias: string) {
  await initialize();
  const tafsir = tafsirModule;
  const work: Work | null = await tafsir.resolveTafsir(alias);
  if (!work) throw new HttpError(410, "Tafsir not found");
  const [works, passages, articles] = await Promise.all([
    tafsir.visibleTafsirs(), tafsir.sitemapPassages(work),
    commentaryHeadings.introductionArticles(work.id),
  ]);
  const index = works.findIndex((b: Work) => b.alias === work.alias && b.lang === work.lang);
  const adjacent = (b?: Work) => b && ({
    href: "/quran/tafsir/" + encodeURIComponent(b.slug),
    title: tafsir.displayShortName(b, "en"),
  });
  const ranges: Record<number, number[][]> = {};
  for (const { surah, ayah, endAyah } of passages)
    (ranges[surah] ||= []).push([ayah, endAyah || ayah]);
  const { name, name_en, title, title_en, author, author_en, death, size, publisher,
    published_year, aqidah, description, shortName, shortName_en } = work;
  return {
    book: { id: work.id, source:work.source, alias: work.alias, slug: work.slug, type: "tafsir", name, name_en, title, title_en, author, author_en,
      death, size, publisher, published_year, aqidah, description, shortName, shortName_en },
    ranges, localSource: work.source === "local",
    introductions: articles.filter((a: Work) => a.intro?.trim() || a.intro_en?.trim())
      .map((a: Work) => ({ id: a.id, h2: Number(a.h2), title: a.title, title_en: a.title_en })),
    previous: adjacent(works[index - 1]), next: adjacent(works[index + 1]),
  };
}

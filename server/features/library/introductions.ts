import { rows } from "../../db.js";
import { authoredIntroduction } from "../search/sources.js";
import { bookPath } from "../../../shared/book-path.js";

export async function introductionHref(bookId: number, type: string, alias: string) {
  const [article] = await rows(
    `SELECT 1 FROM toc t WHERE t.bookId=? AND ${authoredIntroduction} LIMIT 1`, [bookId],
  );
  return article ? bookPath(type, alias) + "/introduction" : null;
}

// The stored chapter-zero slots may also belong to reports. Only authored
// articles participate in the public sequence. Keep the source slot for old anchors.
export function numberArticles<T extends Record<string, unknown>>(articles: T[], offset = 0) {
  return articles.map((article, i) => ({ ...article, sourceH2: article.h2, h2: offset + i + 1 }));
}

export async function introductionTitles(bookId: number) {
  return numberArticles(await rows(
    `SELECT t.id,t.h2,t.title,t.title_en FROM toc t WHERE t.bookId=? AND ${authoredIntroduction} ORDER BY t.h2,t.ordinal,t.id`, [bookId],
  ));
}

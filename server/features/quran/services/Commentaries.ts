import Books from "../../library/services/Books.js";
import runtime from "../../../runtime.js";

async function loadCommentaries() {
  const commentaries = await Books.allCommentaryBooks();
  runtime.commentaries = commentaries;
  runtime.commentariesByAlias = new Map();
  runtime.tafsirAppAliases = new Set();
  runtime.tafsirCarouselBooks = null;
  runtime.tafsirFirstPassages = null;
  runtime.commentaries.forEach(commentary => {
    if (!commentary || !commentary.alias)
      return;
    if (!runtime.commentariesByAlias.has(commentary.alias))
      runtime.commentariesByAlias.set(commentary.alias, []);
    runtime.commentariesByAlias.get(commentary.alias)!.push(commentary);
    if (commentary.source === 'tafsir.app')
      runtime.tafsirAppAliases.add(commentary.alias);
  });
  await Books.refreshUnifiedCatalog();
  return runtime.commentaries;
}

export default {
  loadCommentaries
};

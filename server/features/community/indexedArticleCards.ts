import type { RowDataPacket } from "mysql2";
import { indexName, searchClient } from "../search/client.js";
import { logSlowQuery } from "../../slowQuery.js";
import type { FeedItem } from "./services/Community.js";

interface IndexedCard {
  id: string;
  wallStamp: string;
  wallCard: string;
}
let retryAfter = 0;

export async function indexedArticleCards(members: RowDataPacket[],
  filters: {category: string; tag: string}, offset: number, cursor?: string): Promise<FeedItem[] | undefined> {
  if (!members.length) return [];
  if (Date.now() < retryAfter) return;
  const started = performance.now();
  let failed = false;
  try {
    const fields: (keyof IndexedCard)[] = ["id", "wallStamp", "wallCard"];
    const ids = members.map(row => "article_" + row.source_id);
    let docs: IndexedCard[];
    if (cursor || offset >= 1000) {
      // Activity cursors use a MySQL tie-breaker. Fetch precisely its selected
      // IDs so continuations also work across edits and search generations.
      const index = searchClient("write", 500).index(indexName);
      docs = (await index.getDocuments<IndexedCard>({ids, filter: [], fields, limit: ids.length})).results;
    } else {
      const filter: (string | string[])[] = ["corpus = community", "postKind = article"];
      if (filters.category) filter.push("category = " + JSON.stringify(filters.category));
      if (filters.tag) filter.push(filters.tag.split(",").map(tag => "wallTags = " + JSON.stringify(tag)));
      const index = searchClient("search", 500).index<IndexedCard>(indexName);
      docs = (await index.search("", {filter, sort: ["wallPublished:desc", "wallPostId:desc"],
        offset, limit: ids.length, attributesToRetrieve: fields})).hits;
    }
    const byId = new Map(docs.map(doc => [doc.id, doc]));
    const cards: FeedItem[] = [];
    for (const [i, row] of members.entries()) {
      const doc = byId.get(ids[i]);
      if (!doc?.wallCard || !row.wallStamp || doc.wallStamp !== row.wallStamp) return;
      const card: FeedItem = JSON.parse(doc.wallCard);
      if (String(card.id) !== String(row.source_id) || card.activity !== "post" ||
          card.kind !== "article" || card.status !== "published" || !card.author?.handle ||
          typeof card.feedHtml !== "string" || typeof card.mediaHtml !== "string") return;
      cards.push(card);
    }
    return cards;
  } catch {
    failed = true;
    retryAfter = Date.now() + 5000;
  } finally {
    logSlowQuery(started, failed, () => ({ engine: "meilisearch", operation: "community_filtered_cards", index: indexName }));
  }
}

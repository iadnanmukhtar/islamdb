import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool } from "../../db.js";
import { normalize } from "../../../shared/search-query.js";

type Topic = { id: string; parent: string | null; title: string; title_en: string };

export function buildCanonicalModel(topics: Topic[], sources: string[], revision: string) {
  if (!topics.length || !sources.length) throw Error("Empty canonical TOC");
  const coordinates = new Map<string, number[]>();
  const counters = new Map<string | null, number>();
  const names = new Set<string>();
  for (const { id, parent, title, title_en } of topics) {
    const prefix = parent === null ? [] : coordinates.get(parent);
    const name = JSON.stringify([parent, title.trim()]);
    if (!prefix || prefix.length >= 4 || coordinates.has(id) || names.has(name) ||
        !/^[a-z][\w-]*$/.test(id) || !/\p{Script=Arabic}/u.test(title) || !title_en.trim())
      throw Error("Invalid canonical heading " + id);
    names.add(name);
    const n = (counters.get(parent) ?? 0) + 1;
    counters.set(parent, n);
    coordinates.set(id, [...prefix, n]);
  }
  return {
    topics, sources, coordinates, revision,
    topicsById: new Map(topics.map(t => [t.id, t])),
    // Keep projected DOM identities outside the native TOC ID space.
    readerIds: new Map(topics.map((t, i) => [t.id, -(i + 1)])),
    titles: topics.map(t => ({ id: t.id, text: normalize(t.title + " " + t.title_en) })),
  };
}

type Model = ReturnType<typeof buildCanonicalModel>;
const request = new AsyncLocalStorage<Model>();
let current: Model | undefined;
export function canonicalModel() {
  const model = request.getStore() ?? current;
  if (!model) throw Error("Canonical TOC has not loaded");
  return model;
}
export function withCanonicalModel<T>(run: () => T, model = current) {
  return model ? request.run(model, run) : run();
}

export async function readCanonicalHierarchy(conn: PoolConnection) {
  const [topics] = await conn.query<RowDataPacket[]>(
    "SELECT id,title,parent_id parent,title_en FROM hadith_canonical_nodes ORDER BY ordinal");
  const [sources] = await conn.query<RowDataPacket[]>(
    "SELECT b.alias,s.heading_digest FROM hadith_canonical_sources s JOIN books b ON b.id=s.book_id ORDER BY s.ordinal");
  return { topics: topics as Topic[], sources };
}

async function readRevision(conn: PoolConnection) {
  const [versions] = await conn.query<RowDataPacket[]>("SELECT revision FROM hadith_canonical_revisions WHERE id=1");
  if (!versions.length) throw Error("Canonical TOC has not been imported");
  return "canonical-db-" + versions[0].revision;
}

// Reload atomically. Requests in flight keep their coordinates, titles and cache keys.
export async function refreshCanonicalModel() {
  const conn = await pool.getConnection();
  try {
    if (current && current.revision === await readRevision(conn)) return;
    await conn.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    await conn.query("START TRANSACTION READ ONLY");
    const revision = await readRevision(conn);
    const { topics, sources } = await readCanonicalHierarchy(conn);
    const next = buildCanonicalModel(topics, sources.map(s => s.alias), revision);
    await conn.commit();
    current = next;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

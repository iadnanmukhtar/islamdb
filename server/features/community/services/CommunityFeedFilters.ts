import type {FeedParameters} from "./activityFeed.js";
import createError from "http-errors";
import communityTaxonomy from "./CommunityTaxonomy.js";

export function requireFeedFilterSignIn(
  user: { uid?: string } | null | undefined,
  options: { tag?: unknown; category?: unknown; kind?: unknown; filter?: unknown },
) {
  if (!user?.uid && (options.tag || options.category ||
      (options.kind && options.kind !== 'all') || (options.filter && options.filter !== 'all')))
    throw createError(401, 'Please sign in to filter community activity.');
}

function normalize(options: { category?: unknown; tag?: unknown } = {}) {
  const category = communityTaxonomy.category(options.category) || '';
  const values = Array.isArray(options.tag) ? options.tag : [options.tag === undefined ? '' : options.tag];
  if (!values.length || values.some(tag => typeof tag !== 'string' || tag.length > 500 || tag.includes(','))) throw createError(400, 'Invalid article tag.');
  const tags = [...new Set(values.map((tag: string) => tag.trim().replace(/^#+/, '').trim().toLowerCase()).filter(Boolean))];
  return {category, tag:tags.sort().join(',')};
}
function predicate(filters: ReturnType<typeof normalize>, scope: string, params: FeedParameters) {
  const clauses = ["p.kind='article'"], prefix = scope === 'mine' ? '' : 'public_';
  if (filters.category) { clauses.push(`p.${prefix}category=?`); params.push(filters.category); }
  if (filters.tag) {
    clauses.push(`LOWER(p.${prefix}tags) REGEXP ?`);
    const alternatives = filters.tag.split(',').map(tag => tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    params.push('(^|,)[[:space:]]*#*(' + alternatives.join('|') + ')[[:space:]]*(,|$)');
  }
  return clauses.join(' AND ');
}
export default {normalize, predicate};

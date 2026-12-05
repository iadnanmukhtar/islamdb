import { invalidateReaderCache } from "../../../http/readerCache.js";
import { ensureInteractionType, interactionType, positiveId } from "../interactionTarget.js";
import Utils from "../../reader/services/Utils.js";
import createReflectionRouter from "./reflectionsRoutes.js";
import settingsModule from "../../../../scripts/config.js";

import contentItems from "../../notebook/services/ContentItems.js";
import activityEmailSource from "../services/ActivityEmailSource.js";
import runtime from "../../../runtime.js";

const { settings } = settingsModule;

const ensureCommentsTypeColumn = () => ensureInteractionType("hadiths_comments");

async function targetExists(target: {value:number|string;type?:string|null}) {
  if (target.type === 'content') return !!await contentItems.get(target.value);
  if (target.type === 'toc') {
    const rows = await runtime.query(`SELECT 1 FROM v_toc WHERE tId=${target.value} OR hId=${target.value} LIMIT 1`);
    return !!(rows && rows.length);
  }
  const rows = await runtime.query(`SELECT 1 FROM hadiths WHERE id=${target.value} LIMIT 1`);
  return !!(rows && rows.length);
}

async function flushCommentedCaches() {
  const cacheDir = `${settings.publication.stateDir}/cache`;
  await Promise.all([
    Utils.flushCachedFile(`${cacheDir}/commented.html`),
    Utils.flushCachedFile(`${cacheDir}/commented_feed.xml`),
    Utils.flushCachedFile(`${cacheDir}/commented_rss.xml`)
  ]);
}

export default createReflectionRouter({
  debugName: 'hadithdb:comments',
  table: 'hadiths_comments',
  votesTable: 'hadiths_comments_votes',
  targetParam: 'hadithId',
  targetColumn: 'hadithId',
  typeColumn: '`type`',
  extraSelect: 'ref_num',
  replyAnchor: '#comments',
  invalidTargetError: 'Invalid route parameter',
  targetNotFoundError: 'Comment target not found.',
  prepareTargetStorage: ensureCommentsTypeColumn,
  validateTarget: targetExists,
  parseTarget(value, req) {
    const hadithId = positiveId(value);
    const type = interactionType((req.body && req.body.type) || req.query.type);
    return (!Number.isSafeInteger(hadithId) || hadithId < 1) ? null : { value: hadithId, sql: hadithId, type };
  },
  responseFields(row) {
    return { ref: row.ref_num, type: row.type || 'hadith' };
  },
  notificationFields(row) {
    return { ref: row.ref_num || row.hadithId, type: row.type || 'hadith', targetId: row.hadithId };
  },
  describe: activityEmailSource.describe,
  async afterCreate(target) {
    if (target.type === 'content') {
      await runtime.query(`UPDATE hadiths_comments SET ref_num='items/${target.value}' WHERE hadithId=${target.value} AND type='content'`);
    }
    if (target.type === 'hadith') {
      await runtime.query(`UPDATE hadiths SET commented=(commented+1), lastfixed=CURRENT_TIMESTAMP() WHERE id=${target.value}`);
      await invalidateReaderCache(`item:${target.value}`);
    }
    await flushCommentedCaches();
  },
  async afterEdit(row) {
    if ((row.type || 'hadith') === 'hadith') {
      await runtime.query(`UPDATE hadiths SET lastfixed=CURRENT_TIMESTAMP() WHERE id=${row.hadithId}`);
      await invalidateReaderCache(`item:${row.hadithId}`);
    }
  },
  async afterDelete(row) {
    if ((row.type || 'hadith') === 'hadith') {
      await runtime.query(`UPDATE hadiths SET commented=GREATEST(commented-1, 0), lastfixed=CURRENT_TIMESTAMP() WHERE id=${row.hadithId}`);
      await invalidateReaderCache(`item:${row.hadithId}`);
    }
    await flushCommentedCaches();
  },
  registerExtraRoutes(router, debug) {
    router.get('/counts', async function (req, res, next) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'private');
      const ids = [...new Set((req.query.ids || '').toString().split(',').map(Number).filter(Number.isInteger))];
      const type = interactionType(req.query.type);
      if (!ids.length || ids.length > 100 || ids.some(id => id < 1)) {
        res.status(400).json({ error: 'Provide between 1 and 100 valid hadith ids.' });
        return;
      }
      try {
        await ensureCommentsTypeColumn();
        const rows = type === 'toc'
          ? await runtime.query(`
            SELECT hadithId, COUNT(*) AS count
            FROM hadiths_comments
            WHERE \`type\`='toc'
              AND hadithId IN (${ids.join(',')})
              AND deleted=0
            GROUP BY hadithId
          `)
          : await runtime.query(`SELECT id AS hadithId, commented AS count FROM hadiths WHERE id IN (${ids.join(',')})`);
        const counts: Record<number,number> = {};
        ids.forEach(id => counts[id] = 0);
        rows.forEach(row => counts[row.hadithId] = row.count);
        res.json({ counts });
      } catch (err) {
        debug.error(`Error loading reflection counts:\n${err instanceof Error ? err.stack : String(err)}`);
        next(err);
      }
    });
  }
});

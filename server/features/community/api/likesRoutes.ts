import { invalidateReaderCache } from "../../../http/readerCache.js";
import { ensureInteractionType, insertHeadingInteraction, interactionType, positiveId } from "../interactionTarget.js";
import express from "express";
import {activityAccess, sameRecipient} from "./activityNotifications.js";
import type {AccountProfile} from "../../account/services/LocalAuth.js";
interface LikeEmail {hadithId:number; type:string; ref:string; action:string; user: AccountProfile}
import Utils from "../../reader/services/Utils.js";
import GoogleAuth from "../../account/services/GoogleAuth.js";
import settingsModule from "../../../../scripts/config.js";
import debugModule from "../../reader/services/Debug.js";

import contentItems from "../../notebook/services/ContentItems.js";
import activityEmailSource from "../services/ActivityEmailSource.js";
import notificationEmail from "../services/NotificationEmail.js";

import runtime from "../../../runtime.js";

const { settings } = settingsModule;
/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:Likes');

const {verifyGoogle, sendMail} = activityAccess(debug);
const router = express.Router();
const ensureLikesTypeColumn = () => ensureInteractionType("hadiths_likes");

async function targetForLike(type: string, id: number) {
  if (type === 'content') {
    const item = await contentItems.get(id);
    return item ? {id,type,label:item.title,ref:'items/'+id} : null;
  }
  if (type === 'toc') {
    const rows = await runtime.query(`
      SELECT tId AS id, path
      FROM v_toc
      WHERE tId=${id} OR hId=${id}
      LIMIT 1
    `);
    if (!rows || !rows.length)
      return null;
    return {
      id,
      type,
      label: 'Quran passage',
      ref: rows[0].path || id
    };
  }
  const rows = await runtime.query(`
    SELECT h.id, CONCAT(b.alias, ':', h.num) AS ref_num
    FROM hadiths h
    JOIN books b ON h.bookId = b.id
    WHERE h.id=${id}
    LIMIT 1
  `);
  if (!rows || !rows.length)
    return null;
  return {
    id,
    type,
    label: 'Hadith',
    ref: rows[0].ref_num || id
  };
}

async function sendLikeEmail(payload: LikeEmail) {
  const action = payload.action === 'unlike' ? 'unlike' : 'like';
  const source = await activityEmailSource.describe(payload);
  const message = notificationEmail.render({ kind: action, actor: payload.user, source });
  await sendMail({
      from: runtime.settings.smtp.from,
      to: runtime.settings.smtp.to,
      ...message
  }, "Like email notification failed");
  if (action === 'like')
    await sendLikeParticipantEmails(payload, source);
}

async function sendLikeParticipantEmails(payload: LikeEmail, source: Awaited<ReturnType<typeof activityEmailSource.describe>>) {
  const recipients = await getLikeRecipients(payload);
  if (!recipients.length) return;
  const message = notificationEmail.render({ kind: 'like', actor: payload.user, source });
  await Promise.all(recipients.map(recipient => sendMail({
    from: runtime.settings.smtp.from,
    to: recipient.email,
    ...message
  }, 'Like participant email notification failed')));
}

async function getLikeRecipients(payload: LikeEmail) {
  const rows = await runtime.query(`
    SELECT user_uid, user_provider, user_email
    FROM hadiths_likes
    WHERE hadithId=${payload.hadithId}
      AND \`type\`='${Utils.escSQL(payload.type || 'hadith')}'
      AND user_email IS NOT NULL
  `);
  const seen = new Set();
  const recipients: {email:string}[] = [];
  rows.forEach(row => {
    const email = Utils.trimToEmpty(row.user_email);
    const normalized = email.toLowerCase();
    if (!email || normalized === 'null' || seen.has(normalized) || sameRecipient({user_uid: row.user_uid,user_email: row.user_email,user_provider: row.user_provider}, payload.user)) return;
    seen.add(normalized);
    recipients.push({ email });
  });
  return recipients;
}

router.get('/:hadithId', async function (req, res, next) {
  const hadithId = positiveId(req.params.hadithId);
  const type = interactionType(req.query.type);
  const typeEsc = Utils.escSQL(type);
  if (!Number.isInteger(hadithId) || hadithId < 1) {
    res.status(400).json({ error: `Invalid route parameter 'hadithId=${req.params.hadithId}': value must be a positive integer` });
    return;
  }
  const getLikeCount = async () => {
    const rows = await runtime.query(`
      SELECT COUNT(*) AS cnt
      FROM hadiths_likes
      WHERE hadithId=${hadithId}
        AND \`type\`='${typeEsc}'
    `);
    return rows && rows.length ? rows[0].cnt || 0 : 0;
  };
  const getLikedFlag = async (userUid: string | null) => {
    if (!userUid) return false;
    const uidEsc = Utils.escSQL(userUid);
    const rows = await runtime.query(`
      SELECT 1
      FROM hadiths_likes
      WHERE hadithId=${hadithId}
        AND \`type\`='${typeEsc}'
        AND user_uid='${uidEsc}'
      LIMIT 1
    `);
    return !!(rows && rows.length);
  };
  try {
    await ensureLikesTypeColumn();
    const target = await targetForLike(type, hadithId);
    if (!target) {
      res.status(404).json({ error: 'Like target not found.' });
      return;
    }
    let userUid = null;
    try {
      const user = await GoogleAuth.verifyRequest(req, { allowSession: true });
      userUid = user && user.uid;
    } catch (err) {
      // ignore invalid token for public fetch
    }
    const likes = await getLikeCount();
    const liked = await getLikedFlag(userUid);
    res.json({ likes, liked, type });
  } catch (err) {
    debug.error(`Error fetching likes:\n${err instanceof Error ? err.stack : String(err)}`);
    next(err);
  }
});

router.post('/:hadithId', verifyGoogle, async function (req, res, next) {
  const hadithId = positiveId(req.params.hadithId);
  const type = interactionType((req.body && req.body.type) || req.query.type);
  const typeEsc = Utils.escSQL(type);
  if (!Number.isInteger(hadithId) || hadithId < 1) {
    res.status(400).json({ error: `Invalid route parameter 'hadithId=${req.params.hadithId}': value must be a positive integer` });
    return;
  }
  try {
    await ensureLikesTypeColumn();
    const target = await targetForLike(type, hadithId);
    if (!target) {
      res.status(404).json({ error: 'Like target not found.' });
      return;
    }
    const requestedAction = req.body && req.body.action === 'unlike' ? 'unlike' : 'like';
    const escUid = Utils.escSQL(req.user!.uid);
    const escProvider = Utils.escSQL(req.user!.provider || 'google.com');
    const escName = Utils.escSQL(req.user!.name || 'User');
    const escEmail = req.user!.email ? Utils.escSQL(req.user!.email) : null;
    const escIp = Utils.escSQL(("clientIp" in req ? String(req.clientIp || "") : "") || '');
    const escUa = Utils.escSQL(req.get('user-agent') || '');
    let liked = false;
    let action = 'like';
    const existing = await runtime.query(`
      SELECT id
      FROM hadiths_likes
      WHERE hadithId=${hadithId}
        AND \`type\`='${typeEsc}'
        AND user_uid='${escUid}'
      LIMIT 1
    `);
    if (existing && existing.length) {
      if (requestedAction === 'unlike') {
        await runtime.query(`
          DELETE FROM hadiths_likes
          WHERE hadithId=${hadithId}
            AND \`type\`='${typeEsc}'
            AND user_uid='${escUid}'
          LIMIT 1
        `);
        liked = false;
        action = 'unlike';
      } else {
        liked = true;
        action = 'like';
      }
    } else if (requestedAction === 'like') {
      const insert = `
        INSERT INTO hadiths_likes (hadithId, \`type\`, user_uid, user_provider, user_name, user_email, ip, ua, createdAt)
        VALUES (${hadithId}, '${typeEsc}', '${escUid}', '${escProvider}', '${escName}', ${escEmail ? `'${escEmail}'` : 'NULL'}, '${escIp}', '${escUa}', NOW())
      `;
      if (type !== "toc") await runtime.query(insert);
      else if (!await insertHeadingInteraction(hadithId, insert)) {
        res.status(404).json({ error: 'Like target not found.' });
        return;
      }
      liked = true;
      action = 'like';
    }
    if (type === 'content') await runtime.query(`UPDATE hadiths_likes SET ref_num='items/${hadithId}' WHERE hadithId=${hadithId} AND type='content'`);
    const changed = Boolean(existing?.length) !== liked;
    if (changed && type === 'hadith') {
      // The mutation above has already applied the like or unlike.
      await runtime.query(`
        UPDATE hadiths SET likes=(SELECT COUNT(*) FROM hadiths_likes
          WHERE hadithId=${hadithId} AND \`type\`='hadith'), lastfixed=CURRENT_TIMESTAMP()
        WHERE id=${hadithId}
      `);
      await invalidateReaderCache(`item:${hadithId}`);
    }
    if (changed) {
      await Utils.flushCacheContaining(`${target.ref}`);
      for (const filename of ['liked.html', 'liked_feed.xml', 'liked_rss.xml'])
        await Utils.flushCachedFile(`${settings.publication.stateDir}/cache/${filename}`);
    }
    const countRows = await runtime.query(`
      SELECT COUNT(*) AS cnt FROM hadiths_likes
      WHERE hadithId=${hadithId} AND \`type\`='${typeEsc}'
    `);
    const likes = countRows[0]?.cnt || 0;
    const ref = target.ref || hadithId;
    res.json({ likes, liked, type });
    sendLikeEmail({
      hadithId,
      type,
      ref,
      action,
      user: req.user!
    }).catch(err => debug.error(`Like participant notification failed: ${err.message}\n${err.stack || ''}`));
  } catch (err) {
    debug.error(`Error updating likes:\n${err instanceof Error ? err.stack : String(err)}`);
    next(err);
  }
});

export default router;

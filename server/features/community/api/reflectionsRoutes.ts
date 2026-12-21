import express from "express";
import debugFactory from "../../reader/services/Debug.js";
import { gravatar } from "../../account/avatarUrl.js";
import Utils from "../../reader/services/Utils.js";
import GoogleAuth from "../../account/services/GoogleAuth.js";
import {activityAccess, ownsActivity, sameRecipient, type Logger} from "./activityNotifications.js";
import type {ResultSetHeader, RowDataPacket} from "mysql2";
import {pool} from "../../../db.js";
import { insertHeadingInteraction } from "../interactionTarget.js";
import type {AccountProfile} from "../../account/services/LocalAuth.js";
type Id = number | string;
interface Reflection extends RowDataPacket {id: Id; user_uid:string; user_email:string; user_provider:string; user_name:string; text:string}
interface Target {value:Id; sql:Id; type?:string|null}
interface Vote {upVote?:number; downVote?:number; userVote?:string|null}
interface SourceFields {slug?:string; ref?:string; type?:string; targetId?:Id}
interface Config {
  table:string; votesTable:string; typeColumn?:string; targetColumn:string; targetParam:string; debugName:string;
  extraSelect?:string; replyAnchor:string; invalidTargetError:string; targetNotFoundError?:string;
  describe(fields:SourceFields): {subject:string;url:string} | Promise<{subject:string;url:string}>;
  parseTarget(value:unknown,req:express.Request):Target|null;
  responseFields(row:Reflection):SourceFields; notificationFields(row:Reflection):SourceFields;
  prepareTargetStorage?():Promise<void>; validateTarget?(target:Target):Promise<boolean>;
  afterCreate?(target:Target):Promise<void>; afterEdit?(row:Reflection):Promise<void>; afterDelete?(row:Reflection):Promise<void>;
  registerExtraRoutes?(router:express.Router, debug:Logger):void;
}
type Email = SourceFields & {user: Pick<AccountProfile, "uid" | "name" | "email" | "provider">; text:string};
type VoteEmail = SourceFields & {voter:AccountProfile; direction:"up"|"down"; text:string;row:Reflection;commentId:Id};
import contentMarkdown from "../../notebook/services/ContentMarkdown.js";

import notificationEmail from "../services/NotificationEmail.js";
import userAvatar from "../../account/services/UserAvatar.js";
import communityName from "../services/CommunityName.js";
import community from "../services/Community.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const commonFields = 'parentId, user_uid, user_provider, user_name, user_email, user_photo, text, createdAt, up_vote, down_vote, deleted';

function createReflectionRouter(config: Config) {
  const router = express.Router();
  const debug = debugFactory(config.debugName);
  const selectFields = `id, ${config.targetColumn}${config.typeColumn ? `, ${config.typeColumn}` : ''}${config.extraSelect ? `, ${config.extraSelect}` : ''}, ${commonFields}`;

  const {verifyGoogle, sendMail} = activityAccess(debug);
  function notification(kind: Parameters<typeof notificationEmail.render>[0]["kind"], actor: {name?:string}, source: {subject:string;url:string}, preview:string) {
    return notificationEmail.render({ kind, actor, source, preview,
      noun: config.table === 'blog_comments' ? 'comment' : 'reflection' });
  }

  async function sendCommentEmail(comment: Email) {
    const source = await config.describe(comment);
    await sendMail({ from: runtime.settings.smtp.from, to: runtime.settings.smtp.to,
      ...notification('reflection', comment.user, source, comment.text)
    }, 'Email notification failed');
  }

  async function sendReplyThreadEmails(reply:Email, threadRows:Reflection[]) {
    const recipients = getReplyThreadRecipients(threadRows, reply.user);
    if (!recipients.length) return;
    const source = await config.describe(reply);
    source.url = source.url.includes('#') ? source.url : `${source.url}${config.replyAnchor}`;
    const message = notification('reply', reply.user, source, reply.text);
    await Promise.all(recipients.map(recipient => sendMail({
      from: runtime.settings.smtp.from, to: recipient.email, ...message
    }, 'Reply email notification failed')));
  }

  async function sendVoteEmail(payload:VoteEmail) {
    const source = await config.describe(payload);
    await sendMail({ from: runtime.settings.smtp.from, to: runtime.settings.smtp.to,
      ...notification(payload.direction, payload.voter, source, payload.text)
    }, 'Vote email notification failed');
    const threadRows = await getVoteThreadRows(payload.row);
    await sendVoteThreadEmails(payload, threadRows);
  }

  async function getVoteStats(commentIds:Id[], userUid:string | null = null) {
    if (!commentIds.length) return {} as Record<Id,Vote>;
    const userUidEsc = userUid ? Utils.escSQL(userUid) : null;
    const userSelect = userUidEsc ? `,
             MAX(CASE WHEN user_uid='${userUidEsc}' THEN direction END) AS userVote` : '';
    const rows = await runtime.query(`
      SELECT commentId,
             SUM(direction='up') AS upVote,
             SUM(direction='down') AS downVote
             ${userSelect}
      FROM ${config.votesTable}
      WHERE commentId IN (${commentIds.join(',')})
      GROUP BY commentId
    `);
    const stats: Record<Id,Vote> = {};
    rows.forEach(row => {
      stats[row.commentId] = {
        upVote: row.upVote || 0,
        downVote: row.downVote || 0,
        userVote: userUid ? (row.userVote || null) : null
      };
    });
    return stats;
  }

  async function getReplyThreadRows(target:Target, replyId:Id, parentId:Id) {
    const rows = await runtime.query<Reflection>(`
      SELECT id, parentId, user_uid, user_provider, user_name, user_email, text, createdAt
      FROM ${config.table}
      WHERE ${targetWhere(target)}
        AND deleted=0
      ORDER BY createdAt ASC, id ASC
    `);
    return getThreadRows(rows, parentId).filter(row => row.id !== replyId).concat(rows.filter(row => row.id === replyId));
  }

  async function getVoteThreadRows(row:Reflection) {
    const target = targetFromRow(row);
    const rows = await runtime.query<Reflection>(`
      SELECT id, parentId, user_uid, user_provider, user_name, user_email, text, createdAt
      FROM ${config.table}
      WHERE ${targetWhere(target)}
        AND deleted=0
      ORDER BY createdAt ASC, id ASC
    `);
    return getThreadRows(rows, row.parentId || row.id);
  }

  function getThreadRows(rows:Reflection[], parentId:Id) {
    const byId = new Map<Id,Reflection>();
    const children = new Map<Id,Reflection[]>();
    rows.forEach(row => {
      byId.set(row.id, row);
      const key = row.parentId || 'root';
      if (!children.has(key)) children.set(key, []);
      children.get(key)!.push(row);
    });

    let rootId = parentId;
    let current = byId.get(rootId);
    const seen = new Set();
    while (current && current.parentId && !seen.has(current.id)) {
      seen.add(current.id);
      rootId = current.parentId;
      current = byId.get(rootId);
    }

    const threadRows:Reflection[] = [];
    function visit(id:Id) {
      const row = byId.get(id);
      if (row) threadRows.push(row);
      (children.get(id) || []).forEach(child => visit(child.id));
    }
    visit(rootId);
    return threadRows;
  }

  function getReplyThreadRecipients(threadRows:Reflection[], replier: Parameters<typeof ownsActivity>[1]) {
    const seen = new Set();
    const recipients: {email:string;name:string}[] = [];
    threadRows.forEach(row => {
      const email = Utils.trimToEmpty(row.user_email);
      const normalized = email.toLowerCase();
      if (!email || normalized === 'null' || seen.has(normalized) || sameRecipient(row, replier)) return;
      seen.add(normalized);
      recipients.push({ email, name: row.user_name || 'Community Member' });
    });
    return recipients;
  }

  async function sendVoteThreadEmails(payload:VoteEmail, threadRows:Reflection[]) {
    const recipients = getReplyThreadRecipients(threadRows, payload.voter);
    if (!recipients.length) return;
    const description = await config.describe(payload);
    description.url = description.url.includes('#') ? description.url : `${description.url}${config.replyAnchor}`;
    const message = notification(payload.direction, payload.voter, description, payload.text);
    await Promise.all(recipients.map(recipient => sendMail({
      from: runtime.settings.smtp.from, to: recipient.email, ...message
    }, 'Vote thread email notification failed')));
  }

  function targetFromRow(row:Reflection) {
    const value = row[config.targetColumn];
    return {
      value,
      sql: sqlValue(value),
      type: config.typeColumn ? (row.type || null) : null
    };
  }

  function sqlValue(value:Id) {
    if (typeof value === 'number') return value;
    return `'${Utils.escSQL(Utils.trimToEmpty(value))}'`;
  }

  router.use(function noStoreReflectionResponses(req, res, next) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  if (config.registerExtraRoutes) config.registerExtraRoutes(router, debug);

  router.get(`/:${config.targetParam}`, async function (req, res, next) {
    try {
      const target = await getTarget(req, res);
      if (!target) return;
      let user = null;
      try {
        user = await GoogleAuth.verifyRequest(req, { allowSession: true });
      } catch (err) {
        // Ignore invalid token for public fetch.
      }
      const rows = await runtime.query<Reflection>(`
        SELECT ${selectFields}
        FROM ${config.table}
        WHERE ${targetWhere(target)}
        ORDER BY createdAt DESC
      `);
      await userAvatar.decorateRows(rows);
      const voteStats = await getVoteStats(rows.map(row => row.id), user ? user.uid : null);
      res.json(rows.map(row => formatComment(row, user, voteStats[row.id])));
    } catch (err) {
      debug.error(`Error loading comments:\n${err instanceof Error ? err.stack : String(err)}`);
      next(err);
    }
  });

  router.post(`/:${config.targetParam}`, verifyGoogle, async function (req, res, next) {
    const text = Utils.trimToEmpty(req.body.text);
    const parentId = req.body.parentId ? parseInt(req.body.parentId) : null;
    if (!text || text.length > 10000) {
      res.status(400).json({ error: 'Comment text is required and must be under 10000 characters.' });
      return;
    }
    if (parentId !== null && Number.isNaN(parentId)) {
      res.status(400).json({ error: 'Invalid parent id' });
      return;
    }
    try {
      const target = await getTarget(req, res);
      if (!target) return;
      const parentRows = parentId ? await runtime.query(`
        SELECT user_uid, user_provider, user_email, text
        FROM ${config.table}
        WHERE id=${parentId} AND ${targetWhere(target)}
        LIMIT 1
      `) : [];
      if (parentId && !parentRows.length) {
        res.status(400).json({ error: 'Invalid parent id' });
        return;
      }
      const user = req.user!;
      await community.authorFor(user);
      const typeColumn = config.typeColumn && target.type ? `, ${config.typeColumn}` : '';
      const typeValue = config.typeColumn && target.type ? `, '${Utils.escSQL(target.type)}'` : '';
      const insert = `
        INSERT INTO ${config.table} (${config.targetColumn}${typeColumn}, parentId, user_uid, user_provider, user_name, user_email, user_photo, text, createdAt, deleted)
        VALUES (${target.sql}${typeValue}, ${parentId || 'NULL'}, '${Utils.escSQL(user.uid)}', '${Utils.escSQL(user.provider)}', '${Utils.escSQL(user.name)}', ${user.email ? `'${Utils.escSQL(user.email)}'` : 'NULL'}, ${photoSql(user.photo)}, '${Utils.escSQL(text)}', NOW(), 0)
      `;
      const insertRes = target.type === "toc" ? await insertHeadingInteraction(target.value, insert)
        : (await pool.query<ResultSetHeader>(insert))[0];
      if (!insertRes) {
        res.status(404).json({ error: config.targetNotFoundError || 'Comment target not found.' });
        return;
      }
      if (config.afterCreate) await config.afterCreate(target);
      const rows = await getRowsById(insertRes.insertId);
      const row = rows[0];
      const comment = notificationPayload(row);
      res.status(201).json(formatSavedComment(row, user.photo));
      sendCommentEmail(comment).catch(err => debug.error(`Reflection notification failed: ${err.message}`));
      if (parentRows[0]) {
        getReplyThreadRows(target, row.id, parentId!)
          .then(threadRows => sendReplyThreadEmails(comment, threadRows))
          .catch(err => debug.error(`Reply thread notification failed: ${err.message}\n${err.stack || ''}`));
      }
    } catch (err) {
      debug.error(`Error adding comment:\n${err instanceof Error ? err.stack : String(err)}`);
      next(err);
    }
  });

  router.put('/:commentId', verifyGoogle, async function (req, res, next) {
    const commentId = parseCommentId(req, res);
    if (!commentId) return;
    const text = Utils.trimToEmpty(req.body.text);
    if (!text || text.length > 10000) {
      res.status(400).json({ error: 'Comment text is required and must be under 10000 characters.' });
      return;
    }
    try {
      const rows = await getRowsById(commentId);
      const row = rows[0];
      if (!row) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }
      if (row.deleted) {
        res.status(400).json({ error: 'Comment has been deleted.' });
        return;
      }
      if (!ownsActivity(row, req.user)) {
        res.status(403).json({ error: 'You can only edit your own comment.' });
        return;
      }
      await runtime.query(`UPDATE ${config.table} SET text='${Utils.escSQL(text)}', user_photo=${photoSql(req.user!.photo, 'user_photo')} WHERE id=${commentId}`);
      if (config.afterEdit) await config.afterEdit(row);
      const updated = (await getRowsById(commentId))[0];
      const vote = (await getVoteStats([commentId], req.user!.uid))[commentId] || {};
      res.json(formatSavedComment(updated, req.user!.photo, vote));
    } catch (err) {
      debug.error(`Error updating comment:\n${err instanceof Error ? err.stack : String(err)}`);
      next(err);
    }
  });

  router.delete('/:commentId', verifyGoogle, async function (req, res, next) {
    const commentId = parseCommentId(req, res);
    if (!commentId) return;
    try {
      const row = (await getRowsById(commentId))[0];
      if (!row) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }
      if (!ownsActivity(row, req.user)) {
        res.status(403).json({ error: 'You can only delete your own comment.' });
        return;
      }
      if (!row.deleted) {
        await runtime.query(`DELETE FROM ${config.votesTable} WHERE commentId=${commentId}`);
        await runtime.query(`UPDATE ${config.table} SET deleted=1, up_vote=0, down_vote=0 WHERE id=${commentId}`);
        if (config.afterDelete) await config.afterDelete(row);
      }
      res.json({
        ...formatSavedComment(row, req.user!.photo),
        text: '',
        html: '',
        deleted: true,
        upVote: 0,
        downVote: 0,
        userVote: null,
        canEdit: false,
        canDelete: false
      });
    } catch (err) {
      debug.error(`Error deleting comment:\n${err instanceof Error ? err.stack : String(err)}`);
      next(err);
    }
  });

  router.post('/:commentId/vote', verifyGoogle, async function (req, res, next) {
    const commentId = parseCommentId(req, res);
    if (!commentId) return;
    const direction = req.body.direction === 'up' ? 'up' : req.body.direction === 'down' ? 'down' : null;
    if (!direction) {
      res.status(400).json({ error: 'Vote direction must be "up" or "down".' });
      return;
    }
    try {
      const row = (await getRowsById(commentId))[0];
      if (!row) {
        res.status(404).json({ error: 'Comment not found.' });
        return;
      }
      if (row.deleted) {
        res.status(400).json({ error: 'Comment has been deleted.' });
        return;
      }
      const escUid = Utils.escSQL(req.user!.uid);
      const prevRows = await runtime.query(`
        SELECT direction
        FROM ${config.votesTable}
        WHERE commentId=${commentId} AND user_uid='${escUid}'
        LIMIT 1
      `);
      if (prevRows[0] && prevRows[0].direction === direction) {
        res.json(formatVote(row, (await getVoteStats([commentId], req.user!.uid))[commentId], direction));
        return;
      }
      await runtime.query(`DELETE FROM ${config.votesTable} WHERE commentId=${commentId} AND user_uid='${escUid}'`);
      await runtime.query(`INSERT INTO ${config.votesTable} (commentId, user_uid, direction) VALUES (${commentId}, '${escUid}', '${direction}')`);
      const vote = (await getVoteStats([commentId], req.user!.uid))[commentId] || {};
      await runtime.query(`UPDATE ${config.table} SET up_vote=${vote.upVote || 0}, down_vote=${vote.downVote || 0} WHERE id=${commentId}`);
      await community.recordReflectionVote(req.user!, config.table, commentId, direction);
      res.json(formatVote(row, vote, direction));
      sendVoteEmail({
        ...config.notificationFields(row),
        row,
        direction,
        commentId: row.id,
        text: row.text,
        voter: req.user!
      }).catch(err => debug.error(`Vote thread notification failed: ${err.message}\n${err.stack || ''}`));
    } catch (err) {
      debug.error(`Error voting on comment:\n${err instanceof Error ? err.stack : String(err)}`);
      next(err);
    }
  });

  async function getTarget(req:express.Request, res:express.Response) {
    if (config.prepareTargetStorage) await config.prepareTargetStorage();
    const rawTargetParam = req.params[config.targetParam];
    const target = config.parseTarget(rawTargetParam, req);
    if (!target) {
      res.status(400).json({ error: `${config.invalidTargetError}: ${config.targetParam}=${rawTargetParam}` });
      return null;
    }
    if (target && config.validateTarget && !(await config.validateTarget(target))) {
      res.status(404).json({ error: config.targetNotFoundError || 'Comment target not found.' });
      return null;
    }
    return target;
  }

  function targetWhere(target:Target) {
    const typeClause = config.typeColumn && target.type ? ` AND ${config.typeColumn}='${Utils.escSQL(target.type)}'` : '';
    return `${config.targetColumn}=${target.sql}${typeClause}`;
  }

  function parseCommentId(req:express.Request, res:express.Response) {
    const rawCommentId = (req.params.commentId || '').toString();
    const commentId = /^\d+$/.test(rawCommentId) ? Number(rawCommentId) : NaN;
    if (!Number.isInteger(commentId) || commentId < 1) {
      res.status(400).json({ error: `Invalid route parameter 'commentId=${rawCommentId}': value must be a positive integer` });
      return null;
    }
    return commentId;
  }

  function getRowsById(commentId:Id) {
    return runtime.query<Reflection>(`SELECT ${selectFields} FROM ${config.table} WHERE id=${commentId} LIMIT 1`);
  }

  function notificationPayload(row:Reflection) {
    return {
      ...config.notificationFields(row),
      text: row.text,
      user: { uid: row.user_uid, name: row.user_name, email: row.user_email, provider: row.user_provider }
    };
  }

  function formatComment(row:Reflection, user:AccountProfile | null, vote:Vote = {}) {
    const deleted = !!row.deleted;
    return {
      id: row.id,
      ...config.responseFields(row),
      parentId: row.parentId,
      text: deleted ? '' : row.text,
      html: deleted ? '' : contentMarkdown.renderPublic(row.text, `reflection-${config.table}-${row.id}`),
      deleted,
      ts: row.createdAt,
      upVote: deleted ? 0 : (vote.upVote || row.up_vote || 0),
      downVote: deleted ? 0 : (vote.downVote || row.down_vote || 0),
      userVote: deleted ? null : (vote.userVote || null),
      user: buildCommentUser(row),
      canEdit: !!(ownsActivity(row, user) && !deleted),
      canDelete: !!(ownsActivity(row, user) && !deleted)
    };
  }

  function formatSavedComment(row:Reflection, fallbackPhoto:string|null, vote:Vote = {}) {
    return {
      id: row.id,
      parentId: row.parentId,
      text: row.text,
      html: contentMarkdown.renderPublic(row.text, `reflection-${config.table}-${row.id}`),
      deleted: false,
      ts: row.createdAt,
      upVote: vote.upVote || row.up_vote || 0,
      downVote: vote.downVote || row.down_vote || 0,
      userVote: vote.userVote || null,
      user: buildCommentUser(row, fallbackPhoto),
      canEdit: true,
      canDelete: true
    };
  }

  return router;
}

function getGravatarUrl(email:string|null) {
  const normalized = Utils.trimToEmpty(email).toLowerCase();
  if (!normalized) return null;
  return gravatar(normalized, 64);
}

function photoSql(photo:string|null, fallbackSql = 'NULL') {
  const value = Utils.trimToEmpty(photo).substring(0, 1024);
  return value ? `'${Utils.escSQL(value)}'` : fallbackSql;
}

function buildCommentUser(row:Reflection, fallbackPhoto:string|null = null) {
  return {
    name: communityName(row.user_name, true),
    photo: row.avatarPhoto || row.user_photo || fallbackPhoto || getGravatarUrl(row.user_email),
    avatarFallback: row.avatarFallback || getGravatarUrl(row.user_email)
  };
}

function formatVote(row:Reflection, vote:Vote = {}, direction:string) {
  return {
    id: row.id,
    parentId: row.parentId,
    upVote: vote.upVote || row.up_vote || 0,
    downVote: vote.downVote || row.down_vote || 0,
    userVote: vote.userVote || direction
  };
}

export default createReflectionRouter;

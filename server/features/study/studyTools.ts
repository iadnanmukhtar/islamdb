import googleAuth from "../account/services/GoogleAuth.js";
import notebookDrive from "../notebook/services/NotebookDrive.js";
import notebookReferences from "../notebook/services/NotebookReferences.js";
import userNotebook from "../notebook/services/UserNotebook.js";
import quranReviewCore from "@hadithdb/quran-review-core";
import express from "express";
import { randomUUID } from "node:crypto";
import { HttpError, integer, pool } from "../../db.js";

export const studyTools = express.Router();
async function identity(req: express.Request) {
  const user = await googleAuth
    .verifyRequest(req)
    .catch(() => null);
  if (!user) throw new HttpError(401, "Please sign in.");
  return user.uid;
}
async function notebook(uid: string) {
  const drive = notebookDrive;
  const status = await drive.connectionStatus(uid);
  // A disconnected migrated notebook still belongs to Drive.
  if (status.migrated) return drive;
  await userNotebook.ensureStarted(uid);
  return userNotebook;
}
// Expand public source text without sending the surrounding private note.
studyTools.get("/notebook/reference-text", async (req, res) => {
  const ref = notebookReferences.reference(req.query.reference);
  res.json({ markdown: await notebookReferences.snapshot(ref, req.query.format) });
});
// Render the submitted draft, including device-only notes. No stored note is read or written.
studyTools.post("/notebook/print", (req, res) => {
  const markdown = req.body?.markdown;
  if (typeof markdown !== "string")
    throw new HttpError(400, "A Markdown note is required for printing.");
  res.json({html: userNotebook.render(markdown, {includeHidden: false})});
});
studyTools.get("/study/notes", async (req, res) => {
  const uid = await identity(req);
  const store = await notebook(uid);
  if (typeof req.query.source === "string") {
    const note = await store.get(uid, req.query.source);
    if (req.query.context === "1" && note && "links_explicit" in note && note.links_explicit && !note.attachments?.some((entry: { source_key: string }) => entry.source_key === req.query.source)) {
      res.json({ note:null, source:{ source_key:"general:" + randomUUID(), source_title:"General note", source_url:"/notebook",
        attachments:[{source_key:note.source_key, source_title:note.source_title, source_url:note.source_url}], markdown:"", version:0 } });
      return;
    }
    res.json({ note });
    return;
  }
  const offset = integer(String(req.query.offset || 0), 0, 1000000);
  res.json(
    await store.list(uid, offset, String(req.query.q || ""), String(req.query.tag || "")),
  );
});
studyTools.put("/study/notes", async (req, res) => {
  const uid = await identity(req);
  res.json({ note: await (await notebook(uid)).save(uid, req.body) });
});

studyTools.delete("/study/notes", async (req, res) => {
  const uid = await identity(req);
  await (await notebook(uid)).remove(uid,req.body.source_key,req.body.version,req.body.revision,req.body.removed_media);
  res.json({deleted:true});
});

let practiceTable: Promise<unknown> | undefined;
studyTools.put("/study/practice/:attempt", async (req, res) => {
  const uid = await identity(req);
  const attempt = req.params.attempt;
  const { ref, grade, mistake_count, at } = req.body;
  const match = typeof ref === "string" && ref.match(/^(\d{1,3}):(\d{1,3})$/);
  if (
    !/^[a-f0-9-]{36}$/.test(attempt) ||
    !match ||
    !quranReviewCore.parseRef(+match[1], +match[2]) ||
    !["again", "hard", "good", "easy"].includes(grade) ||
    !Number.isSafeInteger(mistake_count) ||
    mistake_count < 0 ||
    mistake_count > 65535 ||
    !Number.isSafeInteger(at) ||
    at < 0 ||
    at > Date.now() + 86400000
  )
    throw new HttpError(400, "Invalid practice result");
  practiceTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS islamdb_range_practice (
    user_uid VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    attempt CHAR(36) CHARACTER SET ascii NOT NULL, surah SMALLINT UNSIGNED NOT NULL,
    ayah SMALLINT UNSIGNED NOT NULL, grade VARCHAR(8) NOT NULL,
    mistakes SMALLINT UNSIGNED NOT NULL, practiced_ms BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY(user_uid,attempt))`,
    )
    .catch((error) => {
      practiceTable = undefined;
      throw error;
    });
  await practiceTable;
  await pool.execute(
    `INSERT INTO islamdb_range_practice
    (user_uid,attempt,surah,ayah,grade,mistakes,practiced_ms) VALUES (?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE attempt=attempt`,
    [uid, attempt, +match[1], +match[2], grade, mistake_count, at],
  );
  res.json({ saved: true });
});

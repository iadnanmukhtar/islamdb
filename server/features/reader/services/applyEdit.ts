import { refreshEditedHadith } from "../../hadith/services/refreshEditedHadith.js";
import { editExplanation } from "../../sharh/services/explanationEditing.js";
import { editCommentary } from "../../quran/services/commentaryEditing.js";
import {
  updateQuranPassageRange,
  reindexQuranSurah,
  addQuranSection,
  addQuranSubsection,
  updateQuranSubsectionRange,
  deleteQuranSubsection,
  promoteQuranSubsection,
  mergeQuranSubsectionWithNext,
  demoteQuranSection,
  deleteQuranSection,
  isQuranThemeHeading,
  generateAndSaveQuranHeadingTitle,
  invalidateQuranSurahCaches,
  invalidateQuranMushafHeadingPageCaches,
} from "../../quran/services/headingEditing.js";
import {
  type Row,
  type Id,
  sql,
  sqlPreserveWhitespace,
  write,
} from "./editorSql.js";
import { cacheBaseName } from "./DiskCache.js";
import crypto from "crypto";
import fs from "fs";
import type { AccountProfile } from "../../account/services/LocalAuth.js";
import { invalidateReaderCache } from "../../../http/readerCache.js";
type PairChange = Parameters<typeof HadithPairRefresh.refresh>[0];
export type EditResult = {
  code: number;
  message: string;
  grader?: PairChange;
  pair?: PairChange;
  refreshPending?: boolean;
  warning?: boolean;
} & Record<string, unknown>;
type CommandBody = {
  value?: string | number | Record<string, string>;
  grader?: Record<string, unknown>;
  sharhBookId?: unknown;
  pairedSharhTitle?: unknown;
  expectedOriginalId?: unknown;
} & Record<string, unknown>;
type EditStatus = EditResult & { value: unknown };
type StructureCommand = Parameters<typeof bookTocEditing.mutate>[1];
export type ReaderCommand =
  | { id: string; operation: string; body: CommandBody }
  | { id: string; structure: StructureCommand };
type Failure = Error & {
  code?: string;
  errno?: number;
  status?: number;
  statusCode?: number;
  expose?: boolean;
  response?: {
    status?: number;
    data?: { message?: string; error?: { message?: string } };
  };
};
function failure(err: unknown): Failure {
  return err instanceof Error || (err && typeof err === "object")
    ? (err as Failure)
    : new Error(String(err));
}
import createError from "http-errors";
import MySQL from "mysql";
import path from "path";
import Hadith from "../../hadith/services/Hadith.js";
import HadithDeletion from "../../hadith/services/HadithDeletion.js";
import HadithRevision from "../../hadith/services/HadithRevision.js";
import ContentRevision from "./ContentRevision.js";
import HdithMetadata from "../../hadith/services/HdithMetadata.js";
import HadithBilingualPairs from "../../hadith/services/HadithBilingualPairs.js";
import HadithPairRefresh from "../../hadith/services/HadithPairRefresh.js";
import HadithAttributions from "../../hadith/services/HadithAttributions.js";
import HadithChainCategories from "../../hadith/services/HadithChainCategories.js";
import translationRecords from "../../hadith/services/translationRecords.js";
import Arabic from "./Arabic.js";
import Utils from "./Utils.js";
import CommentaryHeadings from "../../quran/services/CommentaryHeadings.js";
import Tafsir from "../../quran/services/Tafsir.js";
import Books from "../../library/services/Books.js";
import VirtualHadithSnapshot from "../../hadith/services/VirtualHadithSnapshot.js";
import VirtualHadithEditing from "../../hadith/services/VirtualHadithEditing.js";
import QuranTocSubdivisions from "../../quran/services/QuranTocSubdivisions.js";
import RuntimeRefresh from "./RuntimeRefresh.js";
import settingsModule from "../../../../scripts/config.js";
import debugModule from "./Debug.js";
import childProcess from "child_process";

import bookTocEditing from "../../library/services/BookTocEditing.js";
import community from "../../community/services/Community.js";
import communityHadithPosts from "../../community/services/CommunityHadithPosts.js";
import legacyGraders from "../../hadith/services/LegacyGraders.js";
import sharhBooks from "../../sharh/services/SharhBooks.js";
import bookaliasesModule from "../../library/services/BookAliases.js";
import commentaries from "../../quran/services/Commentaries.js";
import runtime from "../../../runtime.js";

const { settings } = settingsModule;

const debug = debugModule("hadithdb:Update");

const { spawn } = childProcess;

import { Heading, Item, Library } from "../../library/services/Model.js";

export async function readerUpdate(
  user: AccountProfile,
  command: ReaderCommand,
  publishCache?: () => Promise<void>,
): Promise<EditResult> {
  const result =
    "structure" in command
      ? await saveBookToc(user, command.id, command.structure)
      : await applyEdit(user, command.id, command.operation, command.body);
  if (result.code === 200) {
    if (!publishCache) await invalidateReaderCache();
    else try {
      await publishCache();
    } catch (error) {
      // The edit committed and its durable job will retry publication.
      debug.error("Reader cache publication pending", error);
      return { ...result, warning: true, refreshPending: true, message: "Saved. Reader refresh is pending." };
    }
  }
  return result;
}

async function saveBookToc(
  user: AccountProfile,
  id: string,
  command: StructureCommand,
): Promise<EditResult> {
  let saved: Awaited<ReturnType<typeof bookTocEditing.mutate>>;
  try {
    saved = await bookTocEditing.mutate(id, command, user.uid);
  } catch (cause) {
    const err = failure(cause);
    return {
      code: err.status || err.statusCode || 500,
      message: err.expose ? err.message : "Unable to save the book TOC",
    };
  }
  try {
    await refreshBookTocChange(saved);
    return { code: 200, message: "TOC saved" };
  } catch (error) {
    debug.error(
      `TOC saved but refresh failed for book ${saved.book.id}: ${String(error)}`,
    );
    return {
      code: 200,
      refreshPending: true,
      message:
        "Saved, but reader/search refresh is pending. Reload before making another change.",
    };
  }
}
async function refreshBookTocChange(
  saved: Awaited<ReturnType<typeof bookTocEditing.mutate>>,
) {
  const book = saved.book;
  await Books.touchBookContentLastmodById(book.id);
  if (Number(book.virtual) === 1)
    await VirtualHadithSnapshot.refreshBook(book.id);
  if (Number(book.virtual) !== 1) {
    const ids = saved.hadithIds;
    if (ids.length) {
      const virtualBooks = await runtime.query(
        `SELECT DISTINCT bookId FROM hadiths_virtual WHERE hadithId IN (${ids.map(Number).join(",")})`,
      );
      for (const row of virtualBooks)
        await VirtualHadithSnapshot.refreshBook(row.bookId);
    }
  }
  invalidateBookChapterCache({ book_id: book.id });
  await flushBookCaches(new Set([book.alias]));
  await Utils.flushBookDiskCache(book.alias, { strict: true });
  await Library.reloadBooks();
  await RuntimeRefresh.publish({ invalidateLocal: true });
}

async function applyEdit(
  user: AccountProfile,
  id: string,
  prop: string,
  body: CommandBody,
): Promise<EditResult> {
  const userId = user.uid,
    ids = id.split(",");
  const status: EditStatus = {
    code: 405,
    message: "Did not process",
    value: body.value,
  };
  try {
    var propParts = prop.split(/\./);
    var type = propParts[0];
    var col = propParts[1];
    debug(`update start id:${ids}, prop:${prop}`);
    if (status.value == "…") status.value = null;
    if (body.arabizi)
      status.value = Utils.emptyIfNull(
        Arabic.arabizi2ALALC(String(status.value ?? "")),
      ).trim();
    if (
      typeof status.value === "string" &&
      (col === "text_en" ||
        col === "footnotes_en" ||
        col === "title_en" ||
        col === "intro_en" ||
        col === "body_en" ||
        col === "chain_en" ||
        col === "footnote_en" ||
        col === "note_en" ||
        col === "part_en")
    )
      status.value = Utils.normalizeEnglishAIMarker(status.value);

    if (type === "hadith") {
      const contributionAction = ["title", "title_en"].includes(col)
        ? "title"
        : col === "revise"
          ? "revise"
          : null;
      const contributionBefore = contributionAction
        ? await translationRecords.byId(community.id(ids[0]))
        : null;
      var result: { message?: string } = {};

      if (col === "delete") {
        const deleted = await HadithDeletion.remove(id);
        await refreshDeletedHadith(deleted);
        return {
          code: 200,
          message: "Hadith deleted",
          redirect: `/${deleted.alias}`,
        };
      }

      if (col === "moveup" || col === "movedn") {
        const tocEditor = bookTocEditing;
        if (!/^[1-9]\d*$/.test(String(ids[0])))
          throw createError(400, "Invalid item ID");
        const [movingItem] = await runtime.query(
          `SELECT bookId FROM hadiths WHERE id=${Number(ids[0])}`,
        );
        if (!movingItem) throw createError(404, "Item not found");
        const tocState = await tocEditor.list(movingItem.bookId);
        const moved = await tocEditor.mutate(
          movingItem.bookId,
          {
            action: "moveItem",
            id: ids[0],
            direction: col === "moveup" ? "up" : "down",
            revision: tocState.revision,
          },
          userId,
        );
        try {
          await refreshBookTocChange(moved);
        } catch {
          return {
            code: 200,
            refreshPending: true,
            message: "Saved; reader refresh pending",
          };
        }
        return { code: 200, message: "Item moved" };
      } else if (col === "tocId") {
        result = await write(
          `UPDATE hadiths SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), tocId=${status.value} WHERE id=${ids[0]}`,
        );
      } else {
        // hadith

        if (col === "verified")
          status.value = status.value && status.value !== "" ? 1 : 0;

        if (col === "revise") {
          var revised = await HadithRevision.reviseHadithById(ids[0], {
            userId: userId,
            forceArabicRevision: true,
            source: "admin_revise",
          });
          result = { message: "AI revision complete" };
          status.value = "Revised";
          status.revised = {
            title_en: revised.item.title_en,
            chain: revised.item.chain,
            body: revised.item.body,
            footnote: revised.item.footnote,
            chain_en: revised.item.chain_en,
            body_en: revised.item.body_en,
            footnote_en: revised.item.footnote_en,
          };
        } else {
          result = await write(
            `UPDATE hadiths SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), ${col}=${sql(status.value)} WHERE id=${ids[0]}`,
          );
          const record = await translationRecords.byId(ids[0]);
          if (!record) throw createError(404, "Hadith not found");
          var item = new Item(record);
          // Sirah transcripts store their searchable English text alongside the body.
          if (
            col === "body_en" &&
            (item.doctype === "sirah" ||
              ["sirah", "history"].includes(String(item.book_type)))
          )
            await write(
              `UPDATE hadiths SET text_en=${sql(status.value)} WHERE id=${ids[0]}`,
            );
          if (col === "body_en" && Utils.isFalsey(status.value)) {
            if (Utils.isFalsey(item.body_en) && Utils.isTruthy(item.body)) {
              item.body_en = await Utils.openai(
                buildHadithContextTranslationPrompt(
                  item,
                  "Arabic hadith matn",
                  item.body,
                ),
              );
              item.body_en = "✧ " + Utils.trimToEmpty(item.body_en);
              item.body_en = Utils.replacePBUH(item.body_en);
              status.value = item.body_en;
              await write(
                `UPDATE hadiths SET body_en="${Utils.escSQL(item.body_en)}" WHERE id=${item.hId}`,
              );
            }
          } else if (col === "title_en" && Utils.isFalsey(status.value)) {
            if (Utils.isFalsey(item.title_en) && Utils.isTruthy(item.title)) {
              item.title_en = await Utils.openai(
                buildHadithHeadingPrompt(item, item.title, false),
              );
              item.title_en = "✧ " + Utils.trimToEmpty(item.title_en);
              item.title_en = Utils.replacePBUH(item.title_en);
              status.value = item.title_en;
              await write(
                `UPDATE hadiths SET title_en="${Utils.escSQL(item.title_en)}" WHERE id=${item.hId}`,
              );
            } else if (Utils.isFalsey(item.title_en)) {
              var sourceBody = Utils.isTruthy(item.body)
                ? item.body
                : item.body_en;
              if (Utils.isTruthy(sourceBody)) {
                item.title_en = await Utils.openai(
                  buildHadithHeadingPrompt(item, sourceBody, true),
                );
                item.title_en = "✧ " + Utils.trimToEmpty(item.title_en);
                item.title_en = Utils.replacePBUH(item.title_en);
                status.value = item.title_en;
                await write(
                  `UPDATE hadiths SET title_en="${Utils.escSQL(item.title_en)}" WHERE id=${item.hId}`,
                );
              }
            }
          } else if (col === "footnote_en" && Utils.isFalsey(status.value)) {
            if (
              Utils.isFalsey(item.footnote_en) &&
              Utils.isTruthy(item.footnote)
            ) {
              item.footnote_en = await Utils.openai(
                buildHadithContextTranslationPrompt(
                  item,
                  "Arabic footnote",
                  item.footnote,
                ),
              );
              item.footnote_en = "✧ " + Utils.trimToEmpty(item.footnote_en);
              item.footnote_en = Utils.replacePBUH(item.footnote_en);
              status.value = item.footnote_en;
              await write(
                `UPDATE hadiths SET footnote_en="${Utils.escSQL(item.footnote_en)}" WHERE id=${item.hId}`,
              );
            }
          } else if (col === "chain_en" && Utils.isFalsey(status.value)) {
            if (Utils.isFalsey(item.chain_en) && Utils.isTruthy(item.chain)) {
              item.chain_en = await Utils.openai(
                `${hadithPromptContext(item, "hadith isnad")}\nExtract only the narrator names from this chain, transliterate them using ALA-LC, and separate them with the ">" symbol. Render ibn/bin as "b." and bint as "bt.". Return only the narrator list:\n${item.chain}`,
              );
              item.chain_en = Utils.trimToEmpty(item.chain_en);
              item.chain_en = Utils.replacePBUH(item.chain_en);
              status.value = item.chain_en;
              await write(
                `UPDATE hadiths SET chain_en="${Utils.escSQL(item.chain_en)}" WHERE id=${item.hId}`,
              );
            }
          }
        }
      }

      if (contributionAction) {
        try {
          const contributionAfter =
            col === "revise"
              ? revised!.item
              : await translationRecords.byId(community.id(ids[0]));
          await communityHadithPosts.publish(
            user,
            contributionAction,
            contributionBefore,
            contributionAfter,
          );
        } catch (cause) {
          const err = failure(cause);
          debug.error("Hadith saved but Community post failed: " + err.message);
          status.warning = true;
          result.message =
            "Hadith saved, but its Community post could not be created.";
        }
      }
      status.code = 200;
      status.message = result?.message || "";
      try {
        await refreshEditedHadith(ids[0]);
      } catch (cause) {
        const err = failure(cause);
        debug.error(
          `Hadith ${ids[0]} saved but refresh failed: ${err.stack || err}`,
        );
        status.warning = true;
        status.refreshPending = true;
        status.message =
          "Hadith saved, but search/cache refresh failed. Do not repeat the edit; refresh the affected book before relying on reader results.";
      }
    } else if (type === "legacy_grader") {
      if (col !== "save")
        throw createError(400, "Invalid legacy grader action");
      const grader = (status.grader = await legacyGraders.save(
        id,
        body.grader,
      ));
      status.message =
        id === "new" ? "Legacy grader added" : "Legacy grader saved";
      try {
        await HadithPairRefresh.refresh(grader);
      } catch (cause) {
        const error = failure(cause);
        debug.error(
          `Legacy grader saved but refresh failed: ${error.stack || error}`,
        );
        status.warning = true;
        status.message =
          "Legacy grader saved, but search/cache refresh failed. Do not add it again; refresh the affected books.";
      }
      status.code = 200;
    } else if (type === "hdith_pair") {
      var bilingualPairType = String(body.pairType ?? "").trim();
      if (bilingualPairType === "sharh_title")
        throw createError(400, "Manage Sharh books instead of title pairs");
      var bilingualPairArabic = Utils.trimToEmpty(body.valueAr);
      var bilingualPairEnglish = Utils.trimToEmpty(body.valueEn);
      var bilingualPairOriginalArabic = Utils.trimToEmpty(body.originalAr);
      var bilingualPairOriginalKey = Utils.trimToEmpty(body.originalKey);
      if (!HadithBilingualPairs.TYPES.includes(bilingualPairType))
        throw createError(400, "Invalid bilingual pair type");
      if (col === "merge") {
        const pair = (status.pair = await HadithBilingualPairs.merge(
          bilingualPairType,
          body.mergeKeys,
          body.targetKey,
          bilingualPairArabic,
          bilingualPairEnglish,
        ));
        status.message = `${pair.merged_count} pairs merged. All matching metadata references now use the target pair.`;
        try {
          await HadithPairRefresh.refresh(pair);
        } catch (cause) {
          const error = failure(cause);
          debug.error(
            `Pair merge committed but refresh failed: ${error.stack || error}`,
          );
          status.warning = true;
          status.message =
            "Pairs merged in the database, but search/cache refresh failed. Do not repeat the merge; refresh the affected books before relying on search results.";
        }
      } else if (col === "save") {
        if (!bilingualPairArabic || !bilingualPairEnglish)
          throw createError(400, "Both Arabic and English values are required");
        const pair = (status.pair = await HadithBilingualPairs.save(
          bilingualPairType,
          bilingualPairArabic,
          bilingualPairEnglish,
          bilingualPairOriginalArabic,
          bilingualPairOriginalKey,
        ));
        var affectedPairBooks = pair.affected_book_aliases || [];
        await Promise.all(
          affectedPairBooks.flatMap((bookAlias) => [
            Utils.flushCacheContaining(bookAlias),
            Utils.flushCacheContaining(`book:${bookAlias}`),
          ]),
        );
        status.message = "Bilingual pair saved";
      } else if (col === "delete") {
        if (!bilingualPairOriginalArabic && !bilingualPairArabic)
          throw createError(400, "Arabic value is required");
        await HadithBilingualPairs.hide(
          bilingualPairType,
          bilingualPairOriginalArabic || bilingualPairArabic,
          bilingualPairOriginalKey,
        );
        status.message = "Bilingual pair removed";
      } else {
        throw createError(400, `Invalid bilingual pair action '${col}'`);
      }
      if (bilingualPairType === "narrator")
        HdithMetadata.invalidatePrimaryNarratorSuggestionCache();
      status.code = 200;
    } else if (type === "hdith_metadata") {
      await HdithMetadata.ensureEditableColumns();
      var metadataHadithId = parseInt(ids[0], 10);
      if (!Number.isInteger(metadataHadithId) || metadataHadithId <= 0)
        throw createError(400, "Invalid hadith ID");
      if (
        !["narrator", "narrator_en", "attribution_id", "chain_type"].includes(
          col,
        )
      )
        throw createError(400, `Invalid hadith metadata field '${col}'`);
      status.value = Utils.trimToEmpty(status.value);
      if (!(await HdithMetadata.ensureLocalMetadataRow(metadataHadithId)))
        throw createError(404, "Hadith not found");
      if (col === "attribution_id") {
        var attributionId = Number(status.value);
        var attribution = HadithAttributions.ATTRIBUTIONS.find(
          (item) => item.id === attributionId,
        );
        if (!attribution) throw createError(400, "Invalid hadith attribution");
        await write(
          `UPDATE hadiths SET attributionId=${attribution.id} WHERE id=${metadataHadithId}`,
        );
        await write(
          `UPDATE hdith_hadith_metadata SET attribution=${attribution.id < 0 ? "NULL" : sql(attribution.title)} WHERE hadith_id=${metadataHadithId}`,
        );
        status.value = String(attribution.id);
        status.message = "Hadith attribution updated";
      } else if (col === "chain_type") {
        var requestedChainCategoryKeys = String(status.value || "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean);
        if (
          new Set(requestedChainCategoryKeys).size !==
          requestedChainCategoryKeys.length
        )
          throw createError(400, "Duplicate chain classification");
        var requestedChainCategories = requestedChainCategoryKeys.map((key) =>
          HadithChainCategories.CATEGORIES.find((item) => item.key === key),
        );
        if (requestedChainCategories.some((category) => !category))
          throw createError(400, "Invalid chain classification");
        var chainType = requestedChainCategories
          .map((category) => category!.title)
          .join(" · ");
        await write(
          `UPDATE hdith_hadith_metadata SET chain_type=${sql(chainType)} WHERE hadith_id=${metadataHadithId}`,
        );
        status.value = requestedChainCategoryKeys.join(",");
        status.message = "Hadith chain classification updated";
      } else {
        var pairedNarrator = Utils.trimToEmpty(body.pairedNarrator);
        if (pairedNarrator) {
          var pairedColumn = col === "narrator" ? "narrator_en" : "narrator";
          await write(
            `UPDATE hdith_hadith_metadata SET ${col}=${sql(status.value)}, ${pairedColumn}=${sql(pairedNarrator)} WHERE hadith_id=${metadataHadithId}`,
          );
        } else {
          await write(
            `UPDATE hdith_hadith_metadata SET ${col}=${sql(status.value)} WHERE hadith_id=${metadataHadithId}`,
          );
        }
        status.message =
          col === "narrator"
            ? "Arabic hadith narrator updated"
            : "English hadith narrator updated";
      }
      status.code = 200;
      await refreshEditedHadith(metadataHadithId);
    } else if (type === "hdith_narrator") {
      await HdithMetadata.ensureEditableColumns();
      var narratorTargetId = parseInt(ids[0], 10);
      if (!Number.isInteger(narratorTargetId) || narratorTargetId <= 0)
        throw createError(
          400,
          col === "add" ? "Invalid hadith ID" : "Invalid narrator ID",
        );
      if (col === "add") {
        var narratorName = Utils.trimToEmpty(status.value);
        if (!narratorName) throw createError(400, "Narrator name is required");
        if (!(await HdithMetadata.ensureLocalMetadataRow(narratorTargetId)))
          throw createError(404, "Hadith not found");
        var narratorOrdinal = Number(
          (
            await runtime.query(
              `SELECT COALESCE(MAX(ordinal), 0) + 1 AS ordinal FROM hdith_hadith_narrators WHERE hadith_id=${narratorTargetId}`,
            )
          )[0].ordinal,
        );
        if (narratorOrdinal > 1)
          await write(
            `UPDATE hdith_hadith_narrators SET formula=COALESCE(NULLIF(formula, ''), 'عن') WHERE hadith_id=${narratorTargetId} AND ordinal=${narratorOrdinal - 1}`,
          );
        var narratorSourceSlug = `admin-${crypto.randomBytes(8).toString("hex")}`;
        var insertedNarrator = await write(`INSERT INTO hdith_narrators
          (source_slug, name, name_tashkil, name_ala_lc, fullname, reliability, generation_name, death_text, source_url)
          VALUES (${MySQL.escape(narratorSourceSlug)}, ${sql(narratorName)}, ${sql(narratorName)}, NULL, NULL, NULL, NULL, NULL, '')`);
        await write(`INSERT INTO hdith_hadith_narrators (hadith_id, narrator_id, ordinal, formula, flags_json)
          VALUES (${narratorTargetId}, ${Number(insertedNarrator.insertId)}, ${narratorOrdinal}, NULL, '[]')`);
        HdithMetadata.invalidatePrimaryNarratorSuggestionCache();
        status.createdNarratorId = Number(insertedNarrator.insertId);
        status.code = 200;
        status.message = "Narrator added";
        await refreshEditedHadith(narratorTargetId);
      } else if (col === "delete") {
        var narratorRow = (
          await runtime.query(`SELECT hn.hadith_id, n.source_slug FROM hdith_hadith_narrators hn
          JOIN hdith_narrators n ON n.id=hn.narrator_id WHERE n.id=${narratorTargetId} LIMIT 1`)
        )[0];
        if (!narratorRow) throw createError(404, "Narrator not found");
        if (!String(narratorRow.source_slug || "").startsWith("admin-"))
          throw createError(
            400,
            "Only manually added narrators can be deleted",
          );
        await write(
          `DELETE FROM hdith_hadith_narrators WHERE hadith_id=${Number(narratorRow.hadith_id)} AND narrator_id=${narratorTargetId}`,
        );
        await write(`DELETE FROM hdith_narrators WHERE id=${narratorTargetId}`);
        HdithMetadata.invalidatePrimaryNarratorSuggestionCache();
        status.code = 200;
        status.message = "Narrator deleted";
        await refreshEditedHadith(narratorRow.hadith_id);
      } else {
        throw createError(400, `Invalid narrator operation '${col}'`);
      }
    } else if (type === "hdith_grade") {
      await HdithMetadata.ensureEditableColumns();
      var gradeId = parseInt(ids[0], 10);
      var gradeHadithId = null;
      if (col === "add" || col === "reorder") {
        gradeHadithId = gradeId;
        if (!Number.isInteger(gradeHadithId) || gradeHadithId <= 0)
          throw createError(400, "Invalid hadith ID");
        var gradeHadith = (
          await runtime.query(
            `SELECT id FROM hadiths WHERE id=${gradeHadithId} LIMIT 1`,
          )
        )[0];
        if (!gradeHadith) throw createError(404, "Hadith not found");
        if (col === "reorder") {
          var requestedGradeOrder = String(status.value || "")
            .split(",")
            .map((value) => Number(value))
            .filter(Number.isSafeInteger);
          var existingGradeOrder = (
            await runtime.query(
              `SELECT id FROM hdith_hadith_grades WHERE hadith_id=${gradeHadithId} ORDER BY ordinal, id`,
            )
          ).map((row) => Number(row.id));
          if (
            !requestedGradeOrder.length ||
            new Set(requestedGradeOrder).size !== requestedGradeOrder.length ||
            requestedGradeOrder.some((id) => !existingGradeOrder.includes(id))
          )
            throw createError(400, "Invalid scholarly grade order");
          requestedGradeOrder.push(
            ...existingGradeOrder.filter(
              (id) => !requestedGradeOrder.includes(id),
            ),
          );
          var reorderCases = requestedGradeOrder
            .map((id, index) => `WHEN ${id} THEN ${index + 1}`)
            .join(" ");
          await write(
            `UPDATE hdith_hadith_grades SET ordinal=CASE id ${reorderCases} END WHERE hadith_id=${gradeHadithId}`,
          );
          status.code = 200;
          status.message = "Scholarly grades reordered";
        } else {
          var gradeOrdinal = Number(
            (
              await runtime.query(
                `SELECT COALESCE(MAX(ordinal), 0) + 1 AS ordinal FROM hdith_hadith_grades WHERE hadith_id=${gradeHadithId}`,
              )
            )[0].ordinal,
          );
          var sourceSlug = `admin-${crypto.randomBytes(6).toString("hex")}`;
          var insertGrade = await write(`INSERT INTO hdith_hadith_grades
            (hadith_id, ordinal, source_slug, grader, grader_en, grade, grade_en, grade_category_id, grade_color, source_driver, source_url)
            VALUES (${gradeHadithId}, ${gradeOrdinal}, ${MySQL.escape(sourceSlug)}, 'محدّث', 'Scholar', 'غير محدد', 'Unspecified', 0, ${MySQL.escape(HdithMetadata.gradeColorForCategory(0))}, 'admin', '')`);
          status.createdGradeId = Number(insertGrade.insertId);
          status.code = 200;
          status.message = "Scholarly grade added";
        }
      } else {
        if (!Number.isInteger(gradeId) || gradeId <= 0)
          throw createError(400, "Invalid scholarly grade ID");
        var gradeRow = (
          await runtime.query(
            `SELECT * FROM hdith_hadith_grades WHERE id=${gradeId} LIMIT 1`,
          )
        )[0];
        if (!gradeRow) throw createError(404, "Scholarly grade not found");
        gradeHadithId = Number(gradeRow.hadith_id);
        if (col === "delete") {
          await write(`DELETE FROM hdith_hadith_grades WHERE id=${gradeId}`);
          status.code = 200;
          status.message = "Scholarly grade deleted";
        } else if (col === "grade_category_id") {
          var gradeCategoryId = Number(status.value);
          var gradeColor = HdithMetadata.gradeColorForCategory(gradeCategoryId);
          if (!Number.isInteger(gradeCategoryId) || !gradeColor)
            throw createError(400, "Invalid scholarly grade color");
          await write(
            `UPDATE hdith_hadith_grades SET grade_category_id=${gradeCategoryId}, grade_color=${MySQL.escape(gradeColor)} WHERE id=${gradeId}`,
          );
          status.value = String(gradeCategoryId);
          status.fields = {
            grade_category_id: String(gradeCategoryId),
            grade_color: gradeColor,
          };
          status.code = 200;
          status.message = "Scholarly grade color updated";
        } else if (["grade", "grader", "grade_en", "grader_en"].includes(col)) {
          var pairedBilingualValue = Utils.trimToEmpty(
            body.pairedBilingualValue,
          );
          if (col === "grade_en" && Utils.isFalsey(status.value))
            status.value = Utils.trimToEmpty(
              await Utils.openai(
                `Translate this Arabic hadith grade into concise scholarly English. Return only the translation:\n${gradeRow.grade}`,
              ),
            );
          else if (col === "grader_en" && Utils.isFalsey(status.value))
            status.value = Utils.trimToEmpty(
              await Utils.openai(
                `Transliterate this Arabic scholar name using ALA-LC. Return only the transliteration:\n${gradeRow.grader}`,
              ),
            );
          var pairedBilingualColumn =
            col === "grader"
              ? "grader_en"
              : col === "grader_en"
                ? "grader"
                : undefined;
          var savePairedBilingualValue =
            pairedBilingualColumn && pairedBilingualValue;
          await write(
            `UPDATE hdith_hadith_grades SET ${col}=${sql(status.value)}${savePairedBilingualValue ? `, ${pairedBilingualColumn}=${sql(pairedBilingualValue)}` : ""} WHERE id=${gradeId}`,
          );
          if (pairedBilingualColumn && savePairedBilingualValue)
            status.fields = {
              [col]: status.value,
              [pairedBilingualColumn]: pairedBilingualValue,
            };
          if (col === "grader_en" && Utils.isTruthy(status.value)) {
            var sharedGraderWhere = gradeRow.grader_source_id
              ? `(grader_source_id=${Number(gradeRow.grader_source_id)} OR grader=${MySQL.escape(gradeRow.grader)})`
              : `grader=${MySQL.escape(gradeRow.grader)}`;
            await write(
              `UPDATE hdith_hadith_grades SET grader_en=${sql(status.value)} WHERE ${sharedGraderWhere}`,
            );
            await write(
              `UPDATE graders SET shortName_en=${sql(status.value)} WHERE shortName=${MySQL.escape(gradeRow.grader)}`,
            );
          }
          status.code = 200;
          status.message = "Scholarly grade updated";
        } else {
          throw createError(400, `Invalid scholarly grade field '${col}'`);
        }
      }
      await refreshEditedHadith(gradeHadithId);
    } else if (type === "hdith_sharh" || type === "hdith_toc_sharh") {
      const kind = type === "hdith_sharh" ? "hadith" : "heading";
      await editExplanation(kind, ids[0], col, status, body, userId);
    } else if (type == "commentary") {
      await editCommentary(ids, col, status, userId);
    } else if (type == "toc") {
      let result;
      var shouldRunDefaultHeadingTasks = true;
      var tocHeadingId = ids[0];
      if (col === "revise") {
        var revisedIntro = await ContentRevision.revise("toc", tocHeadingId, {
          userId,
        });
        status.revised = revisedIntro.fields;
        status.fields = revisedIntro.fields;
        status.value = "Revised";
        result = { message: "Introduction revised" };
      } else if (col === "passageRange") {
        result = await updateQuranPassageRange(ids[0], status.value, userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "sectionAdd") {
        result = await addQuranSection(ids[0], status.value, userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "subsectionAdd") {
        result = await addQuranSubsection(ids[0], status.value, userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "subsectionRange") {
        result = await updateQuranSubsectionRange(ids[0], status.value, userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "subsectionDelete") {
        result = await deleteQuranSubsection(ids[0]);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "subsectionPromote") {
        result = await promoteQuranSubsection(ids[0], userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "subsectionMerge") {
        result = await mergeQuranSubsectionWithNext(ids[0], userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "sectionDemote") {
        result = await demoteQuranSection(ids[0], status.value, userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "surahReindex") {
        result = await reindexQuranSurah(ids[0], status.value, userId);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "sectionDelete") {
        result = await deleteQuranSection(ids[0]);
        status.value = result.value;
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "commentaryArticleDelete") {
        result = await CommentaryHeadings.deleteIntroductionArticle(ids[0]);
        status.value = result.value;
        await finishIntroductionHeadingChange(result.value.bookId);
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "commentaryArticleAdd") {
        result = await CommentaryHeadings.addIntroductionArticle(
          ids[0],
          typeof body.value === "object" ? body.value : {},
          userId,
        );
        status.value = result.value;
        var introductionBook = await finishIntroductionHeadingChange(ids[0]);
        if (introductionBook.type === "hadith") {
          await invalidateHeadingCachesByHeadingId(result.value.chapterId);
        }
        shouldRunDefaultHeadingTasks = false;
      } else if (col === "commentarySurahEnsure") {
        var commentarySurah = Number.parseInt(
          typeof body.value === "object" ? body.value.surah : "",
          10,
        );
        var ensuredCommentaryHeading = await CommentaryHeadings.ensureChapter(
          ids[0],
          commentarySurah,
          userId,
        );
        result = { message: "Commentary surah introduction created" };
        status.value = { id: ensuredCommentaryHeading.id, h1: commentarySurah };
        await finishCommentaryHeadingChange(ids[0]);
        shouldRunDefaultHeadingTasks = false;
      } else {
        if (["title", "intro"].includes(col) && status.value != null)
          status.value = Utils.normalizeArabicHonorifics(String(status.value)).replace(/[ \t]{2,}/g, " ").trim();
        result = await write(
          `UPDATE toc SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), ${col}=${sql(status.value)} WHERE id=${tocHeadingId}`,
        );
      }
      if (col === "title_en" && Utils.isFalsey(status.value)) {
        var heading = new Heading(
          (
            await runtime.query(`SELECT * FROM v_toc WHERE hId=${tocHeadingId}`)
          )[0],
        );
        if (isQuranThemeHeading(heading)) {
          status.value = await generateAndSaveQuranHeadingTitle(
            heading,
            col,
            userId,
          );

          await Books.touchBookContentLastmodById(heading.book_id);
          await invalidateQuranSurahCaches(heading.h1);
          await invalidateQuranMushafHeadingPageCaches(heading);
          shouldRunDefaultHeadingTasks = false;
        } else if (
          col === "title_en" &&
          Utils.isFalsey(heading.title_en) &&
          Utils.isTruthy(heading.title)
        ) {
          heading.title_en = await Utils.openai(
            buildHeadingTranslationPrompt(
              heading,
              "hadith book heading",
              heading.title,
            ),
          );
          heading.title_en = "✧ " + Utils.trimToEmpty(heading.title_en);
          heading.title_en = Utils.replacePBUH(heading.title_en);
          status.value = heading.title_en;
          await write(
            `UPDATE toc SET title_en="${Utils.escSQL(heading.title_en)}" WHERE id=${heading.id}`,
          );
        }
      } else if (col === "intro_en" && Utils.isFalsey(status.value)) {
        var heading = new Heading(
          (await runtime.query(`SELECT * FROM v_toc WHERE hId=${ids[0]}`))[0],
        );
        if (Utils.isFalsey(heading.intro_en) && Utils.isTruthy(heading.intro)) {
          heading.intro_en = await Utils.openai(
            buildHeadingTranslationPrompt(
              heading,
              "hadith book heading introduction",
              heading.intro,
            ),
          );
          heading.intro_en = "✧ " + Utils.trimToEmpty(heading.intro_en);
          heading.intro_en = Utils.replacePBUH(heading.intro_en);
          status.value = heading.intro_en;
          await write(
            `UPDATE toc SET intro_en="${Utils.escSQL(heading.intro_en)}" WHERE id=${heading.id}`,
          );
        }
      }
      status.code = 200;
      status.message = result?.message || "";
      try {
        if (shouldRunDefaultHeadingTasks) {
          var invalidatedHeading =
            await invalidateHeadingCachesByHeadingId(tocHeadingId);
          var commentaryHeadingBook =
            invalidatedHeading &&
            (await CommentaryHeadings.book(invalidatedHeading.book_id));
          if (commentaryHeadingBook) {
            await Books.touchBookContentLastmodById(commentaryHeadingBook.id);
            await flushCommentaryIntroductionCaches(commentaryHeadingBook);
          }
          if (
            ["title", "title_en"].includes(col) &&
            invalidatedHeading &&
            isQuranThemeHeading(invalidatedHeading)
          ) {
            QuranTocSubdivisions.invalidateSectionRanges();
            await invalidateQuranSurahCaches(invalidatedHeading.h1);
            await invalidateQuranMushafHeadingPageCaches(invalidatedHeading);
          }
          VirtualHadithSnapshot.queueHeading(tocHeadingId);
        } else if ([
          "passageRange", "sectionAdd", "sectionDelete", "sectionDemote", "surahReindex",
          "subsectionAdd", "subsectionRange", "subsectionDelete", "subsectionPromote", "subsectionMerge",
        ].includes(col)) {
          // These change the passage or subsection boundaries in translation EPUBs
          // and bypass the normal heading revision update above.
          await Books.touchBookContentLastmodById(0);
        }
      } catch (cause) {
        const err = failure(cause);
        debug.error(`${err.message}:\n${err.stack || ""}`);
        throw err;
      }
    } else if (type == "book") {
      if (col === "flushDisk") {
        const book = (
          await runtime.query(
            `SELECT id, alias FROM books WHERE id=${Number(ids[0])} LIMIT 1`,
          )
        )[0];
        if (!book) throw createError(404, "Book not found");
        const flushed = await Utils.flushBookDiskCache(book.alias, {
          strict: true,
        });
        await RuntimeRefresh.publish();
        return {
          code: 200,
          message: "Book disk cache flushed",
          value: flushed,
        };
      }
      var bookColumns = [
        "shortName_en",
        "shortName",
        "name_en",
        "name",
        "title_en",
        "title",
        "author",
        "author_en",
        "authorShortName",
        "authorShortName_en",
        "death",
        "published_year",
        "publisher",
        "description",
        "aqidah",
        "size",
      ];
      if (!bookColumns.includes(col) && col !== "alias")
        throw createError(400, `Invalid book field '${col}'`);
      if (col === "authorShortName" || col === "authorShortName_en") {
        status.value = Utils.trimToEmpty(status.value);
        if ([...String(status.value)].length > 255)
          throw createError(
            400,
            "Author short names must be 255 characters or fewer",
          );
      }
      if (col === "size") {
        status.value = Utils.trimToEmpty(status.value);
        if (status.value && !["sm", "md", "lg"].includes(String(status.value)))
          throw createError(400, `Invalid book size '${status.value}'`);
      }
      if (col === "alias") {
        const BookAliases = bookaliasesModule;
        await Books.ensureBookContentLastmodColumn();
        const renamed = await BookAliases.save(
          ids[0],
          String(status.value ?? ""),
        );
        await Books.refreshReaderDownloads(renamed.book);
        try {
          await BookAliases.refresh(renamed.book);
          return {
            code: 200,
            value: renamed.book.alias,
            message:
              renamed.book.type === "sharh"
                ? "Book alias saved."
                : "Book alias saved. Previous URLs redirect to the new alias.",
          };
        } catch (cause) {
          const error = failure(cause);
          debug.error(
            `Book alias saved but refresh failed: ${error.stack || error.message}`,
          );
          try {
            await Library.reloadBooks();
            await commentaries.loadCommentaries();
            await RuntimeRefresh.publish();
          } catch (cause) {
            const refreshError = failure(cause);
            debug.error(
              `Book alias runtime refresh failed: ${refreshError.message}`,
            );
          }
          return {
            code: 200,
            value: renamed.book.alias,
            refreshPending: true,
            warning: true,
            message:
              "Alias saved, but refresh is incomplete. Save this alias again to retry.",
          };
        }
      }
      var beforeBook = (
        await runtime.query(`SELECT * FROM books WHERE id=${ids[0]} LIMIT 1`)
      )[0];
      var bookValueSql =
        col === "description"
          ? sqlPreserveWhitespace(status.value)
          : sql(status.value);
      await Books.ensureBookContentLastmodColumn();
      let result = await write(
        `UPDATE books SET ${col}=${bookValueSql}, content_lastmod=GREATEST(CURRENT_TIMESTAMP(), COALESCE(content_lastmod, '1970-01-01') + INTERVAL 1 SECOND) WHERE id=${ids[0]}`,
      );
      if (!result || result.affectedRows < 1)
        throw createError(404, "Book not found");
      if (isQuranCatalogBook(beforeBook)) await Hadith.a_reinit();
      else await Library.reloadBooks();
      var afterBook = (
        await runtime.query(`SELECT * FROM books WHERE id=${ids[0]} LIMIT 1`)
      )[0];
      await Books.refreshReaderDownloads(afterBook);
      var bookAliases = new Set<string>();
      if (beforeBook && beforeBook.alias) bookAliases.add(beforeBook.alias);
      if (afterBook && afterBook.alias) bookAliases.add(afterBook.alias);
      if (beforeBook && beforeBook.type === "sharh") {
        HdithMetadata.invalidateSharhTitleSuggestionCache();
        const ownerAliases = await sharhBooks.affectedBookAliases(
          beforeBook.id,
        );
        ownerAliases.forEach((alias) => bookAliases.add(alias));
        await RuntimeRefresh.publish();
      }
      await flushBookCaches(bookAliases);
      if (isQuranCatalogBook(beforeBook) || isQuranCatalogBook(afterBook))
        await flushQuranCatalogBookCaches(bookAliases);
      status.code = 200;
      status.message = result?.message || "";
      try {
        if (
          (beforeBook && beforeBook.virtual == 1) ||
          (afterBook && afterBook.virtual == 1)
        )
          VirtualHadithSnapshot.queueBook(ids[0]);
      } catch (cause) {
        const err = failure(cause);
        debug.error(`${err.message}:\n${err.stack || ""}`);
      }
    } else if (type == "hadith_virtual") {
      let result: { message?: string } = {};
      if (
        [
          "add_selected",
          "replace_selected",
          "replace_delete",
          "del",
          "ref_num",
          "hadithId",
        ].includes(col)
      ) {
        let replacementId = status.value;
        if (col === "ref_num") {
          const targets =
            await runtime.query(`SELECT h.id FROM hadiths h JOIN books b ON b.id=h.bookId
            WHERE CONCAT(b.alias, ':', h.num)=${MySQL.escape(String(status.value).trim())}`);
          if (targets.length !== 1)
            throw createError(400, "Select an exact original hadith reference");
          replacementId = targets[0].id;
        }
        const action = ["ref_num", "hadithId"].includes(col)
          ? "replace_selected"
          : col;
        const selected =
          action === "del"
            ? await VirtualHadithEditing.remove(id)
            : await VirtualHadithEditing.selectHadith(
                id,
                replacementId,
                action,
                userId,
                body.expectedOriginalId,
              );
        if (col === "del") await refreshVirtualHadithEdit(selected);
        else {
          // The transaction is committed. A whole-book snapshot/index refresh can
          // exceed the proxy timeout and must not turn a saved edit into a failure.
          status.refreshPending = true;
          void safeBackground(
            `refreshing saved virtual hadith ${selected.id}`,
            () => refreshVirtualHadithEdit(selected, true),
          );
        }
        status.code = 200;
        status.message =
          col === "del"
            ? "Virtual hadith deleted"
            : action === "replace_delete"
              ? "Hadith replaced and placeholder deleted"
              : action === "replace_selected"
                ? "Hadith replaced"
                : "Hadith added";
      } else {
        if (col !== "num" && col !== "num0")
          throw createError(400, "Unknown virtual entry action");
        // hadith virtual
        var curr = (
          await runtime.query(
            `SELECT * from hadiths_virtual WHERE id=${ids[0]}`,
          )
        )[0];
        if (!curr) throw new Error("Hadith not found");
        result = await queryWithMysqlLockRetry(
          `UPDATE hadiths_virtual SET lastmod_user='${userId}', lastfixed=CURRENT_TIMESTAMP(), ${col}=${sql(status.value)} WHERE id=${ids[0]}`,
          `hadith_virtual.${col} id=${ids[0]}`,
        );

        status.code = 200;
        status.message = result?.message || "";
      }
    } else if (type == "hadiths_sim") {
      let result: Awaited<ReturnType<typeof write>> | undefined;

      if (col == "add") {
        var simPairs = similarPairsFromIds(ids);
        result = await write(`INSERT IGNORE INTO hadiths_sim
          (hadithId1, hadithId2) VALUES ${simPairs.map((pair) => `(${pair[0]}, ${pair[1]})`).join(",")}`);
        for (const pair of simPairs) {
          result = await write(`DELETE FROM hadiths_sim_candidates
            WHERE (hadithId1=${pair[0]} AND hadithId2=${pair[1]}) OR (hadithId1=${pair[1]} AND hadithId2=${pair[0]})`);
        }
        status.value = "Added";
      } else if (col == "demote") {
        var simPairs = similarPairsFromIds(ids);
        await Hadith.a_suppressSimilarCandidate(simPairs[0][0], simPairs[0][1]);
        result = await write(`INSERT IGNORE INTO hadiths_sim_candidates
          (hadithId1, hadithId2, rating) VALUES ${simPairs.map((pair) => `(${pair[0]}, ${pair[1]}, 1)`).join(",")}`);
        for (const pair of simPairs) {
          result = await write(`DELETE FROM hadiths_sim
            WHERE (hadithId1=${pair[0]} AND hadithId2=${pair[1]}) OR (hadithId1=${pair[1]} AND hadithId2=${pair[0]})`);
        }
        status.value = "Moved";
      } else if (col == "del") {
        var simPairs = similarPairsFromIds(ids);
        await Hadith.a_suppressSimilarCandidate(simPairs[0][0], simPairs[0][1]);
        for (const pair of simPairs) {
          result = await write(`DELETE FROM hadiths_sim_candidates
            WHERE (hadithId1=${pair[0]} AND hadithId2=${pair[1]}) OR (hadithId1=${pair[1]} AND hadithId2=${pair[0]})`);
          result = await write(`DELETE FROM hadiths_sim
            WHERE (hadithId1=${pair[0]} AND hadithId2=${pair[1]}) OR (hadithId1=${pair[1]} AND hadithId2=${pair[0]})`);
        }
      } else if (col == "delall") {
        await suppressAllVisibleSimilarCandidates(ids[0]);
        result = await write(`DELETE FROM hadiths_sim_candidates
          WHERE hadithId1=${ids[0]} OR hadithId2=${ids[0]}`);
      }
      status.code = 200;
      status.message = result?.message || "";
    }
  } catch (cause) {
    const err = failure(cause);
    status.message = updateErrorMessage(err);
    status.code = updateErrorStatus(err);
    var valuePreview = Utils.trimToEmpty(status.value + "").substring(0, 120);
    debug.error(
      `update failed id:${ids || id}, prop:${prop}, value:${valuePreview}: ${status.message}\n${err.stack || ""}`,
    );
  } finally {
    debug(
      `update status:${status.code}, id:${ids}, prop:${prop}, value:${(status.value + "").trim().substring(0, 20)}`,
    );
    debug(status.message);
  }

  return status;
}

async function queryWithMysqlLockRetry(
  sqlText: string,
  label: string,
  options: { attempts?: number; delayMs?: number } = {},
) {
  options = options || {};
  var attempts = Number(options.attempts || 3);
  var delayMs = Number(options.delayMs || 75);
  attempts = Number.isInteger(attempts) && attempts > 0 ? attempts : 3;
  delayMs = Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : 75;
  var lastErr;
  for (var attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await write(sqlText);
    } catch (cause) {
      const err = failure(cause);
      lastErr = err;
      if (!isTransientMysqlLockError(err) || attempt >= attempts) throw err;
      debug.error(
        `retrying transient mysql lock error ${attempt}/${attempts} for ${label || "query"}: ${err.code || err.errno || ""} ${err.message}`,
      );
      await sleepMs(delayMs * attempt);
    }
  }
  throw lastErr;
}

function isTransientMysqlLockError(err: Failure) {
  if (!err) return false;
  return (
    err.code === "ER_LOCK_DEADLOCK" ||
    err.code === "ER_LOCK_WAIT_TIMEOUT" ||
    err.errno === 1213 ||
    err.errno === 1205
  );
}

function sleepMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function flushBookCaches(bookAliases: Iterable<string>) {
  var cacheDir = `${settings.publication.stateDir}/cache`;
  var aliases = Array.from(bookAliases || []).filter(Boolean);
  for (const bookAlias of aliases) await Utils.flushCacheContaining(bookAlias);
  await Utils.flushCachedFile(
    Utils.cacheFileFromFilename("_books", "html", "books", "hadith"),
  );
  await Utils.flushCachedFile(
    Utils.cacheFileFromFilename(
      "_books-makeover-v14",
      "html",
      "books",
      "hadith",
    ),
  );
  await Utils.flushCachedFile(Utils.cacheFileFromFilename("_books"));
  await Utils.flushCachedFile(`${cacheDir}/_books.html`);
  if (!fs.existsSync(cacheDir)) return;
  for (const filename of fs.readdirSync(cacheDir)) {
    const cachedName = cacheBaseName(filename);
    if (cachedName === "_books" || cachedName === "_books.html") {
      await Utils.flushCachedFile(`${cacheDir}/${cachedName}`);
      continue;
    }
    for (const bookAlias of aliases) {
      if (
        cachedName === `_${bookAlias}` ||
        cachedName === `_${bookAlias}.html` ||
        cachedName.startsWith(`_${bookAlias}_`) ||
        cachedName.startsWith(`_${bookAlias}?`)
      ) {
        await Utils.flushCachedFile(`${cacheDir}/${cachedName}`);
        break;
      }
    }
  }
}

function isQuranCatalogBook(book: Row) {
  return book && (book.type === "tafsir" || book.type === "trans");
}

async function flushQuranCatalogBookCaches(bookAliases: Iterable<string>) {
  var cacheDir = `${settings.publication.stateDir}/cache`;
  var aliases = Array.from(
    new Set(Array.from(bookAliases || []).filter(Boolean)),
  );
  aliases.forEach((alias) => Tafsir.invalidateMemoryCaches(alias));
  await Utils.flushCacheContaining("tafsirs");
  await Utils.flushCacheContaining("tafsir:books");
  await Utils.flushCachedFile(
    Utils.cacheFileFromFilename("_books", "html", "books", "hadith"),
  );
  await Utils.flushCachedFile(
    Utils.cacheFileFromFilename(
      "_books-makeover-v14",
      "html",
      "books",
      "hadith",
    ),
  );
  await Utils.flushCachedFile(Utils.cacheFileFromFilename("_books"));
  await Utils.flushCachedFile(`${cacheDir}/_books.html`);
  await Utils.flushCachedFile(`${cacheDir}/_books`);
  for (const alias of aliases) {
    await Utils.flushCacheContaining(`tafsir:${alias}`);
    await Utils.flushCacheContaining(`translation:${alias}`);
  }
}

async function flushCommentaryIntroductionCaches(book: Row) {
  if (!book || !book.alias) return;
  await flushQuranCatalogBookCaches(new Set([book.alias]));
  const cacheDir = Utils.cacheBookDirectory(book.alias, book.type);
  if (!fs.existsSync(cacheDir)) return;
  for (const filename of fs.readdirSync(cacheDir))
    await Utils.flushCachedFile(`${cacheDir}/${filename}`);
}

async function finishCommentaryHeadingChange(bookId: Id) {
  const book = await CommentaryHeadings.book(bookId);
  if (!book) throw createError(404, "Commentary book not found");
  await Books.touchBookContentLastmodById(book.id);
  await flushCommentaryIntroductionCaches(book);
}

async function finishIntroductionHeadingChange(bookId: Id) {
  const book = await CommentaryHeadings.introductionBook(bookId);
  if (!book) throw createError(404, "Book not found");
  if (book.type !== "hadith") {
    await Books.touchBookContentLastmodById(book.id);
    await flushCommentaryIntroductionCaches(book);
    return book;
  }
  await Books.touchBookContentLastmodById(book.id);
  await Promise.all([
    Utils.flushCacheContaining(book.alias),
    Utils.flushCacheContaining(`book:${book.alias}`),
  ]);
  return book;
}

function updateErrorStatus(err: Failure) {
  var code = err?.status || err?.statusCode || err?.response?.status || 500;
  code = parseInt(String(code), 10);
  if (!Number.isInteger(code) || code < 400 || code > 599) return 500;
  return code;
}

function updateErrorMessage(err: Failure) {
  var upstreamMessage =
    err?.response?.data?.error?.message || err?.response?.data?.message;
  if (upstreamMessage) return upstreamMessage;
  if (err?.response?.status === 429)
    return "OpenAI rate limit exceeded. Wait a bit and retry.";
  return err?.message || "Unable to process update";
}

function similarPairsFromIds(ids: string[]) {
  var pairs = [];
  for (var i = 0; i + 1 < ids.length; i += 2) {
    var id1 = parseInt(ids[i], 10);
    var id2 = parseInt(ids[i + 1], 10);
    if (
      !Number.isInteger(id1) ||
      id1 <= 0 ||
      !Number.isInteger(id2) ||
      id2 <= 0
    )
      throw new Error(`Invalid similar hadith pair: ${ids[i]},${ids[i + 1]}`);
    if (id1 !== id2) pairs.push([id1, id2]);
  }
  if (pairs.length < 1) throw new Error("No similar hadith pair provided");
  return pairs;
}

async function suppressAllVisibleSimilarCandidates(parentId: Id) {
  parentId = parseInt(String(parentId), 10);
  if (!Number.isInteger(parentId) || parentId <= 0) return null;
  var item = await translationRecords.byId(parentId);
  if (!item) return null;
  var candidates = await Hadith.a_dbGetSimilarCandidates(new Item(item));
  var ids = candidates
    .filter((candidate) => candidate.similarCandidate)
    .map((candidate) =>
      parseInt(
        String(candidate.actual ? candidate.actual.id : candidate.id),
        10,
      ),
    )
    .filter((id) => Number.isInteger(id) && id > 0);
  return await Hadith.a_suppressSimilarCandidates(parentId, ids);
}

export async function startSimilarHadithProcess(hadithId: Id) {
  hadithId = parseInt(String(hadithId), 10);
  if (!Number.isInteger(hadithId) || hadithId <= 0)
    throw new Error(`Invalid hadith id: ${hadithId}`);

  var item = (
    await runtime.query(`SELECT id FROM hadiths WHERE id=${hadithId} LIMIT 1`)
  )[0];
  if (!item) throw new Error(`Hadith not found: ${hadithId}`);

  var rootDir = settingsModule.root;
  var logDir = path.join(settings.publication.stateDir, "logs");
  fs.mkdirSync(logDir, { recursive: true });
  var logPath = path.join(logDir, "findSimilar.log");
  var out = fs.openSync(logPath, "a");
  var err = fs.openSync(logPath, "a");
  var child = null;
  try {
    child = spawn(
      process.execPath,
      ["dist/scripts/find-similar.js", "--id", String(hadithId)],
      {
        cwd: rootDir,
        detached: true,
        stdio: ["ignore", out, err],
      },
    );
  } finally {
    fs.closeSync(out);
    fs.closeSync(err);
  }
  child.unref();
  debug(
    `started similar-hadith scan pid=${child.pid} id=${hadithId} log=${logPath}`,
  );
  return child;
}

function buildHadithContextTranslationPrompt(
  item: Row,
  sourceLabel: string,
  sourceText: unknown,
) {
  var lines = [
    hadithPromptContext(item, sourceLabel),
    "Translate the requested Arabic text into clear English.",
    "Use the hadith body below only as context for meaning, pronouns, references, and technical terminology.",
    'In personal names, render ibn/bin as "b." and bint as "bt.".',
    "Return only the translation of the requested text, not the hadith body or any explanation.",
    "",
    "Arabic hadith body context:",
    Utils.trimToEmpty(item.body),
  ];
  lines.push("", `${sourceLabel} to translate:`, Utils.trimToEmpty(sourceText));
  return lines.join("\n");
}

function hadithPromptContext(item: Row, contentType: string) {
  return [
    "Treat this as classical Islamic hadith literature.",
    `Content type: ${contentType || "hadith record"}.`,
    `Hadith collection: ${Utils.trimToEmpty(item.book_name_en || item.book_shortName_en || item.book_name || item.book_shortName || item.book_alias)}.`,
    `Reference: ${Utils.trimToEmpty(item.ref)}.`,
    `Chapter context: ${Utils.trimToEmpty(item.h1_title_en || item.h2_title_en || item.h3_title_en || item.h1_title || item.h2_title || item.h3_title)}.`,
  ].join("\n");
}

function buildHadithHeadingPrompt(
  item: Row,
  sourceText: unknown,
  inferFromBody: boolean,
) {
  return [
    hadithPromptContext(item, "hadith heading"),
    inferFromBody
      ? "Generate a concise English hadith heading in sentence case from the following hadith matn."
      : "Translate the following Arabic hadith heading into concise English in sentence case.",
    "Use the collection and chapter context to preserve the heading’s hadith-specific meaning.",
    'In personal names, render ibn/bin as "b." and bint as "bt.".',
    "Return only the heading.",
    "",
    Utils.trimToEmpty(sourceText),
  ].join("\n");
}

function buildHeadingTranslationPrompt(
  heading: Row,
  contentType: string,
  sourceText: unknown,
) {
  return [
    "Treat this as classical Islamic literature.",
    `Content type: ${contentType}.`,
    `Book: ${Utils.trimToEmpty(heading.book_name_en || heading.book_shortName_en || heading.book_name || heading.book_shortName || heading.book_alias)}.`,
    `Book reference: ${Utils.trimToEmpty(heading.ref || heading.path)}.`,
    `Parent heading context: ${Utils.trimToEmpty(heading.h1_title_en || heading.h1_title)} / ${Utils.trimToEmpty(heading.h2_title_en || heading.h2_title)}.`,
    "Translate the requested text into clear English using the book, genre, and heading hierarchy as context.",
    'In personal names, render ibn/bin as "b." and bint as "bt.".',
    "Return only the translation.",
    "",
    Utils.trimToEmpty(sourceText),
  ].join("\n");
}

async function invalidateHeadingCachesByHeadingId(headingId: Id) {
  headingId = parseInt(String(headingId), 10);
  if (!Number.isInteger(headingId) || headingId <= 0) return;
  var headings = await runtime.query(`SELECT * FROM v_toc WHERE hId=${headingId}
    ORDER BY book_virtual, book_id`);
  if (headings.length < 1) return null;
  for (const heading of headings) {
    await Books.touchBookContentLastmodById(heading.book_id);
    invalidateBookChapterCache(heading);
    await flushHeadingPathCaches(heading);
  }
  return (
    headings.find((heading) => Number(heading.book_virtual) !== 1) ||
    headings[0]
  );
}

function invalidateBookChapterCache(heading: Row) {
  try {
    var book = Library.instance.findBook(heading.book_id ?? heading.book_alias);
    if (book) book.chapters = undefined;
  } catch (cause) {
    const error = failure(cause);
    debug.error(
      `unable to invalidate in-memory chapter cache for heading ${heading.hId}: ${error.message}\n${error.stack || ""}`,
    );
  }
}

async function flushHeadingPathCaches(heading: Row) {
  var bookAlias = Utils.trimToEmpty(heading.book_alias);
  var cacheDir = Utils.cacheBookDirectory(
    bookAlias,
    bookAlias === "quran" ? "quran" : "hadith",
  );
  if (!fs.existsSync(cacheDir)) return;
  var prefixes = buildHeadingCachePrefixes(heading);
  if (prefixes.length < 1) return;
  for (const filename of fs.readdirSync(cacheDir)) {
    for (const prefix of prefixes) {
      var normalized = `_${prefix.replace(/\//g, "_")}`;
      const cachedName = cacheBaseName(filename);
      if (
        cachedName === `${normalized}.html` ||
        cachedName.startsWith(`${normalized}_`) ||
        cachedName.startsWith(`${normalized}?`)
      ) {
        await Utils.flushCachedFile(`${cacheDir}/${cachedName}`);
        break;
      }
    }
  }
}

function buildHeadingCachePrefixes(heading: Row) {
  var bookAlias = Utils.trimToEmpty(heading.book_alias);
  var h1 = normalizeHeadingNumber(heading.h1);
  var h2 = normalizeHeadingNumber(heading.h2);
  var prefixes = [];
  if (bookAlias && h1) {
    prefixes.push(`${bookAlias}/${h1}`);
    if (parseInt(heading.level, 10) >= 2 && h2)
      prefixes.push(`${bookAlias}/${h1}/${h2}`);
  }
  return prefixes;
}

function normalizeHeadingNumber(value: unknown) {
  if (value === undefined || value === null || value === "") return "";
  var numeric = Number(value);
  if (!Number.isFinite(numeric)) return `${value}`.trim();
  if (numeric === Math.floor(numeric)) return `${numeric}`;
  return `${numeric}`.replace(/\.0+$/, "");
}

async function safeBackground<T>(label: string, fn: () => Promise<T>) {
  try {
    await fn();
  } catch (cause) {
    const err = failure(cause);
    debug.error(`${label} failed: ${err.message}\n${err.stack || ""}`);
  }
}

async function waitForQueuedVirtualSnapshot(bookId: Id) {
  for (;;) {
    let state;
    try {
      [state] = await runtime.query(`SELECT
        EXISTS(SELECT 1 FROM v_hadiths_virtual_snapshot_refresh_queue WHERE book_id=${Number(bookId)}) AS pending,
        (@@global.event_scheduler='ON' AND EXISTS(SELECT 1 FROM information_schema.EVENTS
          WHERE EVENT_SCHEMA=DATABASE() AND EVENT_NAME='process_v_hadiths_virtual_snapshot_refresh_queue'
            AND STATUS='ENABLED')) AS scheduled`);
    } catch (cause) {
      const error = failure(cause);
      if (error.code === "ER_NO_SUCH_TABLE") return false;
      throw error;
    }
    if (!Number(state?.scheduled)) return false;
    if (!Number(state.pending)) return true;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}

async function refreshDeletedHadith(
  deleted: Awaited<ReturnType<typeof HadithDeletion.remove>>,
) {
  HdithMetadata.invalidatePrimaryNarratorSuggestionCache();
  invalidateBookChapterCache({ book_id: deleted.bookId });
  await Books.touchBookContentLastmodById(deleted.bookId);
  await Utils.flushCacheContaining(`${deleted.alias}:${deleted.num}`);
  await Utils.flushCacheContaining(`book:${deleted.alias}`);
  await flushBookCaches(new Set([deleted.alias]));
  await Library.reloadBooks();
  await Utils.flushBookDiskCache(deleted.alias, { strict: true });
}

async function refreshVirtualHadithEdit(
  selected: {
    bookId: Id;
    alias: string;
    hadithIds: Id[];
    deleted?: Awaited<ReturnType<typeof HadithDeletion.remove>> | null;
  },
  useDatabaseQueue = false,
) {
  if (selected.deleted) await refreshDeletedHadith(selected.deleted);
  // The virtual-row triggers enqueue the edit inside its transaction. The
  // scheduled event removes the request after committing the snapshot.
  if (
    !useDatabaseQueue ||
    !(await waitForQueuedVirtualSnapshot(selected.bookId))
  )
    await write(`CALL refresh_v_hadiths_virtual_snapshot(${selected.bookId})`);
  await Books.touchBookContentLastmodById(selected.bookId);
  invalidateBookChapterCache({ book_id: selected.bookId });
  await flushBookCaches(new Set([selected.alias]));
  await Utils.flushBookDiskCache(selected.alias, { strict: true });
  // Reader invalidation must still finish if a search backend is unavailable.
  await Library.reloadBooks();
  await RuntimeRefresh.publish();
  for (const hadithId of selected.hadithIds)
    await safeBackground(
      `indexing saved virtual hadith source ${hadithId}`,
      () => refreshEditedHadith(hadithId, { refreshSnapshot: false }),
    );
}

import bookAliases from "../library/services/BookAliases.js";
import legacyGraders from "../hadith/services/LegacyGraders.js";
import hadithBilingualPairs from "../hadith/services/HadithBilingualPairs.js";
import { catalogGradeReports } from "../hadith/gradeDependencies.js";
import { logFailure } from "../../logFailure.js";
import { Router } from "express";
import { HttpError, pool } from "../../db.js";
import { refreshBookCatalog } from "../library/books.js";
import { editScope, emptyEditScope } from "../search/editScope.js";
import { readerUpdate } from "./services/applyEdit.js";

export const catalogAdmin = Router();
const pairTypes = [
  "narrator",
  "attribution",
  "chain_classification",
  "grader",
  "grade",
];
catalogAdmin.get("/:type", async (req, res) => {
  const { type } = req.params;
  const q = String(req.query.q || "").slice(0, 250);
  if (type === "aliases") return res.json(await bookAliases.list());
  if (type === "legacy") return res.json(await legacyGraders.list());
  if (!pairTypes.includes(type)) throw new HttpError(400, "Unknown dictionary");
  const pairs = hadithBilingualPairs;
  res.json(
    type === "narrator"
      ? await pairs.searchNarrators(q, 100)
      : await pairs.list(type, q, 100),
  );
});
catalogAdmin.post("/:type/:command", async (req, res) => {
  const { prepareEditIndex, queueEditIndex, runEditIndex, withIndexIntent } =
    await import("../search/contentIndex.js");
  const { type, command } = req.params;
  const id = String(req.body.id ?? "");
  const numericId = /^\d+$/.test(id) && Number.isSafeInteger(Number(id));
  if (type === "aliases" && command === "save" && numericId && Number(id) > 0) {
    const scope = await editScope("book", id, true);
    const job = await withIndexIntent({ kind: "book", id }, scope, () =>
      readerUpdate(req.user!, { id, operation: "book.alias", body: req.body }),
    );
    if (job.result.code === 200) await refreshBookCatalog();
    const indexed = await runEditIndex(job.id);
    return res.status(job.result.code).json({
      ...job.result,
      refreshPending: job.result.refreshPending || !indexed,
    });
  }
  let operation: string;
  if (type === "legacy" && command === "save" && (numericId || id === "new"))
    operation = "legacy_grader.save";
  else if (
    pairTypes.includes(type) &&
    ["save", "merge", "delete"].includes(command)
  ) {
    operation = "hdith_pair." + command;
  } else throw new HttpError(400, "Unknown catalog action");
  if (["legacy", "grader", "grade"].includes(type)) {
    const affected = await catalogGradeReports(type, req.body);
    const selector = {
      kind: "grades",
      id: affected[0] || "0",
      relatedReports: affected.slice(1),
    };
    const before = await editScope(
      selector.kind,
      selector.id,
      false,
      selector.relatedReports,
    );
    const job = await withIndexIntent(selector, before, () =>
      readerUpdate(req.user!, {
        id,
        operation,
        body: { ...req.body, pairType: type },
      }),
    );
    const indexed = await runEditIndex(job.id);
    return res.status(job.result.code).json({
      ...job.result,
      refreshPending: job.result.refreshPending || !indexed,
    });
  }
  await prepareEditIndex();
  const result = await readerUpdate(req.user!, {
    id,
    operation,
    body: { ...req.body, pairType: type },
  });
  const ids: string[] = [
    ...new Set<string>(
      (result.grader || result.pair)?.affected_hadith_ids?.map(String) || [],
    ),
  ];
  if (result.code === 200 && ids.length) {
    // Persist the identifiers returned by the committed metadata update before expanding its hierarchy.
    try {
      const job = await queueEditIndex(pool, emptyEditScope(), {
        kind: "item",
        id: ids[0],
        structural: false,
        relatedReports: ids.slice(1),
      });
      result.refreshPending = !(await runEditIndex(job)) || result.warning;
    } catch (error) {
      logFailure("Catalog reindex registration failed after save", error, {
        type,
        command,
        affectedCount: ids.length,
        firstId: ids[0],
      });
      result.warning = true;
      result.message = "Saved. Search refresh needs attention.";
    }
  }
  res.status(result.code).json(result);
});

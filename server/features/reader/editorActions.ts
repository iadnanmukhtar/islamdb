import { affectedGradeReports } from "../hadith/gradeDependencies.js";
import { invalidateReaderCache } from "../../http/readerCache.js";
import { Router, type Request, type Response } from "express";
import { HttpError, required, rows } from "../../db.js";
import { refreshBookCatalog } from "../library/books.js";
import { editScope } from "../search/editScope.js";
import { shared } from "../../shared.js";

type Option = { value: string; label: string };
type Field = {
  key: string;
  label: string;
  value?: string;
  options?: Option[];
  type?: string;
};
type Action = {
  op: string;
  id: string;
  label: string;
  fields: Field[];
  destructive?: boolean;
};
const input = (
  key: string,
  label: string,
  value: unknown = "",
  type = "text",
): Field => ({ key, label, value: String(value ?? ""), type });
const options = (records: Record<string, any>[], key = "id", label = "label") =>
  records.map((r) => ({
    value: String(r[key]),
    label: String(r[label] ?? r[key]),
  }));
const select = (
  key: string,
  label: string,
  choices: Option[],
  value?: unknown,
): Field => ({
  key,
  label,
  options: choices,
  value: String(value ?? choices[0]?.value ?? ""),
});
const choice = (values: string[]) =>
  values.map((value) => ({ value, label: value }));
const positive = (value: unknown) =>
  /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
const sourceRef = () =>
  input("reference", "Original hadith reference", "", "reference");
const multiOrder = (records: Record<string, any>[]) => ({
  ...select(
    "value",
    "Order",
    records.map((r) => ({
      value: String(r.id),
      label:
        r.label ||
        [r.grader_en || r.grader, r.grade_en || r.grade]
          .filter(Boolean)
          .join(" · ") ||
        String(r.id),
    })),
    records.map((r) => r.id).join(","),
  ),
  type: "order",
});
const legacy = () => shared("./routes/update");

export async function readerUpdate(req: Request, res: Response) {
  const result = await new Promise<Record<string, any>>((resolve, reject) => {
    const buffered = Object.create(res) as Response;
    let statusCode = 200;
    Object.assign(buffered, {
      status(code: number) {
        statusCode = code;
        return buffered;
      },
      set() {
        return buffered;
      },
      setHeader() {
        return buffered;
      },
      write() {
        return true;
      },
      json: (body: Record<string, unknown>) =>
        resolve({ code: statusCode, ...body }),
      send: (message: string) => reject(new HttpError(400, String(message))),
      end: (body: string) => resolve(JSON.parse(body)),
    });
    legacy()(req, buffered, (err: unknown) =>
      reject(err || Error("Unknown editing operation")),
    );
  });
  if (result.code === 200) await invalidateReaderCache();
  return result;
}

async function describe(kind: string, id: string) {
  if (!positive(id) && !(kind === "book" && id === "0"))
    throw new HttpError(400, "Invalid editor target");
  const actions: Action[] = [];
  let revision = "";
  const add = (
    op: string,
    label: string,
    fields: Field[] = [],
    target: string | number = id,
    destructive = false,
  ) => actions.push({ op, label, fields, id: String(target), destructive });
  const value = (label: string, v?: unknown, type?: string) =>
    input("value", label, v, type);
  if (kind === "item") {
    const h = required(
      (
        await rows(
          `SELECT h.*,b.alias,b.type FROM hadiths h JOIN books b ON b.id=h.bookId WHERE h.id=? AND b.type IN ('hadith','sirah','history')`,
          [id],
        )
      )[0],
    );
    add("hadith.num", "Reference number", [value("Number", h.num)]);
    add("hadith.verified", "Verification", [
      select(
        "value",
        "Verified",
        [
          { value: "", label: "No" },
          { value: "1", label: "Yes" },
        ],
        h.verified ? "1" : "",
      ),
    ]);
    add("hadith.highlight", "Highlight date", [
      value(
        "Date",
        h.highlight ? new Date(h.highlight).toISOString().slice(0, 10) : "",
        "date",
      ),
    ]);
    if (h.type === "hadith") {
      const [grades, legacyGrades, graders, narrators, meta, explanations] =
        await Promise.all([
          rows(
            "SELECT * FROM hdith_hadith_grades WHERE hadith_id=? ORDER BY ordinal,id",
            [id],
          ),
          rows(
            "SELECT id,CONCAT_WS(' · ',grade_en,grade) label FROM grades ORDER BY id",
          ),
          rows(
            "SELECT id,CONCAT_WS(' · ',shortName_en,shortName) label FROM graders ORDER BY shortName_en",
          ),
          rows(
            "SELECT n.id,n.name,n.source_slug FROM hdith_hadith_narrators hn JOIN hdith_narrators n ON n.id=hn.narrator_id WHERE hn.hadith_id=? ORDER BY hn.ordinal",
            [id],
          ),
          rows(
            "SELECT narrator,narrator_en,chain_type FROM hdith_hadith_metadata WHERE hadith_id=?",
            [id],
          ),
          rows(
            "SELECT id,COALESCE(title_en,title) label FROM hdith_hadith_sharh WHERE hadith_id=? ORDER BY COALESCE(ordinal,65535),id",
            [id],
          ),
        ]);
      add("hadith.gradeId", "Legacy grade", [
        select("value", "Grade", options(legacyGrades), h.gradeId),
      ]);
      add("hadith.graderId", "Legacy grader", [
        select("value", "Grader", options(graders), h.graderId),
      ]);
      add("hdith_metadata.narrator", "Primary narrator", [
        value("Arabic", meta[0]?.narrator),
        input("pairedNarrator", "English", meta[0]?.narrator_en),
      ]);
      add("hdith_metadata.narrator_en", "English narrator", [
        value("English", meta[0]?.narrator_en),
      ]);
      add("hdith_metadata.attribution_id", "Attribution", [
        select(
          "value",
          "Attribution",
          options(
            shared("./lib/HadithAttributions").ATTRIBUTIONS,
            "id",
            "title_en",
          ),
          h.attributionId,
        ),
      ]);
      const chains = shared("./lib/HadithChainCategories");
      add("hdith_metadata.chain_type", "Chain classifications", [
        {
          ...select(
            "value",
            "Classifications",
            options(chains.CATEGORIES, "key", "title_en"),
            chains
              .parse(meta[0]?.chain_type)
              .map((c: { key: string }) => c.key)
              .join(","),
          ),
          type: "multiple",
        },
      ]);
      add("hdith_narrator.add", "Add chain narrator", [value("Arabic name")]);
      for (const n of narrators.filter((n) =>
        n.source_slug?.startsWith("admin-"),
      ))
        add(
          "hdith_narrator.delete",
          "Remove narrator · " + n.name,
          [],
          n.id,
          true,
        );
      add("hdith_grade.add", "Add scholarly grade");
      for (const g of grades) {
        const label = " · " + (g.grader_en || g.grader || g.id);
        for (const [field, name] of [
          ["grade", "Arabic grade"],
          ["grade_en", "English grade"],
          ["grader", "Arabic grader"],
          ["grader_en", "English grader"],
        ])
          add(
            "hdith_grade." + field,
            name + label,
            [value(name, g[field])],
            g.id,
          );
        add(
          "hdith_grade.grade_category_id",
          "Grade category" + label,
          [
            select(
              "value",
              "Category",
              options(shared("./lib/HdithMetadata").HDITH_GRADE_COLOR_OPTIONS),
              g.grade_category_id,
            ),
          ],
          g.id,
        );
        add("hdith_grade.delete", "Remove grade" + label, [], g.id, true);
      }
      if (grades.length > 1)
        add("hdith_grade.reorder", "Reorder scholarly grades", [
          multiOrder(grades),
        ]);
      add("hdith_sharh.add", "Add explanation", [
        value("Arabic source title"),
        input("pairedSharhTitle", "English source title"),
      ]);
      add("hdith_sharh.import_dorar", "Import Dorar explanation", [
        value("Dorar URL", "", "url"),
      ]);
      if (explanations.length > 1)
        add("hdith_sharh.reorder", "Reorder explanations", [
          multiOrder(explanations),
        ]);
      for (const [op, label] of [
        ["add", "Add similar hadith"],
        ["del", "Remove similar hadith"],
        ["demote", "Move similar hadith to candidates"],
      ])
        add("hadiths_sim." + op, label, [sourceRef()], id, op !== "add");
      add("hadiths_sim.delall", "Clear similar candidates", [], id, true);
      add("hadith.similar", "Find similar hadiths");
      add("hadith.enrich", "Enrich from hdith.com", [
        input("hdithUrl", "Source URL (optional)", "", "url"),
      ]);
      add("hadith.revise", "Revise Arabic and English");
    }
    const itemHeadings = await rows(
      "SELECT id,CONCAT_WS(' · ',CONCAT_WS('.',h1,h2,h3),COALESCE(NULLIF(title_en,''),title)) label FROM toc WHERE bookId=? ORDER BY ordinal,id",
      [h.bookId],
    );
    add("hadith.tocId", "Assign source heading", [
      select("value", "Heading", options(itemHeadings), h.tocId),
    ]);
    add("hadith.moveup", "Move source passage up");
    add("hadith.movedn", "Move source passage down");
    add("hadith.delete", "Delete source passage", [], id, true);
  } else if (kind === "virtual") {
    const v = required(
      (
        await rows(
          "SELECT v.*,b.alias FROM hadiths_virtual v JOIN books b ON b.id=v.bookId WHERE v.id=?",
          [id],
        )
      )[0],
    );
    add("hadith_virtual.num", "Collection reference", [
      value("Display number", v.num),
    ]);
    add("hadith_virtual.num0", "Collection sort number", [
      value("Sort number", v.num0, "number"),
    ]);
    add("hadith_virtual.add_selected", "Insert after this entry", [
      sourceRef(),
    ]);
    add("hadith_virtual.replace_selected", "Replace source hadith", [
      sourceRef(),
    ]);
    if (String(v.ref_num).startsWith("misc:" + v.alias + "-"))
      add(
        "hadith_virtual.replace_delete",
        "Replace and delete placeholder",
        [sourceRef()],
        id,
        true,
      );
    revision = String(v.hadithId);
    add("hadith_virtual.del", "Remove collection entry", [], id, true);
  } else if (kind === "book") {
    const b = required((await rows("SELECT * FROM books WHERE id=?", [id]))[0]);
    if (b.type !== "quran")
      add("book.alias", "Book alias", [value("Alias", b.alias)]);
    for (const key of [
      "description",
      "publisher",
      "published_year",
      "death",
      "size",
      "aqidah",
    ]) {
      const label = {
        published_year: "Publication year",
        death: "Author’s death",
        size: "Book size",
        aqidah: "Aqidah",
        description: "Description",
        publisher: "Publisher",
      }[key]!;
      add("book." + key, label, [
        key === "size"
          ? select("value", label, choice(["", "sm", "md", "lg"]), b.size)
          : value(label, b[key], key === "description" ? "textarea" : "text"),
      ]);
    }
    if (["tafsir", "trans"].includes(b.type) && b.source === "local") {
      for (const lang of ["en", "ar"])
        add(
          "newCommentary." + lang,
          "Add " + (lang === "en" ? "English" : "Arabic") + " passage",
          [
            input("surah", "Surah", "", "number"),
            input("start", "First ayah", "", "number"),
            input("end", "Last ayah", "", "number"),
            value("Text", "", "textarea"),
          ],
        );
    }
    if (["hadith", "trans", "tafsir"].includes(b.type))
      add("toc.commentaryArticleAdd", "Add introduction article", [
        input("title_en", "English title"),
        input("title", "Arabic title"),
      ]);
    if (["trans", "tafsir"].includes(b.type))
      add("toc.commentarySurahEnsure", "Add surah introduction", [
        input("surah", "Surah", "", "number"),
      ]);
    if (["hadith", "sirah"].includes(b.type)) {
      const state = await shared("./lib/BookTocEditing").list(id);
      revision = state.revision;
      const headings = state.headings.map((h: Record<string, any>) => ({
        ...h,
        label:
          [h.h1, h.h2, h.h3].slice(0, h.level).map(Number).join(".") +
          " · " +
          (h.title_en || h.title || ""),
      }));
      const items = state.items.map((i: Record<string, any>) => ({
        value: String(i.id),
        label: String(i.num),
        heading: String(i.tocId),
      }));
      const heading = select("headingId", "Heading", options(headings));
      for (const [level, label] of [
        [1, "chapter"],
        [2, "section"],
        [3, "subsection"],
      ] as const) {
        const parent = options(
          headings.filter((h: Record<string, any>) => h.level === level - 1),
        );
        if (level === 1 || parent.length)
          add("structure.add" + level, "Add " + label, [
            ...(level === 1
              ? []
              : [select("parentId", "Parent heading", parent)]),
            input("title_en", "English title"),
            input("title", "Arabic title"),
          ]);
      }
      if (headings.length)
        add("structure.delete", "Delete empty heading", [heading], id, true);
      if (items.length && headings.length)
        add("structure.assign", "Assign passage to heading", [
          select("itemId", "Passage", items),
          heading,
        ]);
      if (!Number(b.virtual)) {
        const direction = select(
          "direction",
          "Direction",
          choice(["up", "down"]),
        );
        if (headings.length)
          add("structure.moveHeading", "Move heading", [heading, direction]);
        if (items.length)
          add("structure.moveItem", "Move passage", [
            select("itemId", "Passage", items),
            direction,
          ]);
      }
    }
  } else if (kind === "heading") {
    const h = required(
      (
        await rows(
          "SELECT t.*,b.alias FROM toc t JOIN books b ON b.id=t.bookId WHERE t.id=?",
          [id],
        )
      )[0],
    );
    if (h.alias !== "quran" && Number(h.level) >= 2) {
      add("toc.start", "Starting reference", [value("Reference", h.start)]);
      add("toc.start0", "Starting sort number", [
        value("Sort number", h.start0, "number"),
      ]);
    }
    add("toc.revise", "Revise introduction");
    if (
      !h.quran_subdivision &&
      h.alias === "quran" &&
      [2, 3].includes(h.level)
    ) {
      const range = [
        input(
          "startAyah",
          "First ayah",
          String(h.start).split(":")[1],
          "number",
        ),
        input("endAyah", "Last ayah", String(h.end).split(":")[1], "number"),
      ];
      const title = [
        input("title_en", "English title"),
        input("title_ar", "Arabic title"),
      ];
      if (h.level === 2) {
        add("toc.passageRange", "Change passage range", range);
        add("toc.sectionAdd", "Add passage", [
          ...range,
          ...title,
          select("position", "Position", choice(["after", "before"])),
        ]);
        add("toc.subsectionAdd", "Add subsection", [...range, ...title]);
        if (Number(h.h2) > 1)
          add("toc.sectionDemote", "Demote passage", [], id, true);
        add("toc.sectionDelete", "Delete passage heading", [], id, true);
      } else {
        add("toc.subsectionRange", "Change subsection range", range);
        add("toc.subsectionPromote", "Promote subsection");
        add("toc.subsectionMerge", "Merge with next subsection", [], id, true);
        add("toc.subsectionDelete", "Delete subsection", [], id, true);
      }
      add("toc.surahReindex", "Reindex surah");
    } else if (h.alias !== "quran") {
      add("hdith_toc_sharh.add", "Add heading explanation", [
        value("Arabic source title"),
        input("pairedSharhTitle", "English source title"),
      ]);
      const explanations = await rows(
        "SELECT id,COALESCE(NULLIF(title_en,''),title) label FROM hdith_toc_sharh WHERE toc_id=? ORDER BY COALESCE(ordinal,65535),id",
        [id],
      );
      if (explanations.length > 1)
        add("hdith_toc_sharh.reorder", "Reorder explanations", [
          multiOrder(explanations),
        ]);
      if (h.level === 2 && Number(h.h1) === 0)
        add(
          "toc.commentaryArticleDelete",
          "Delete introduction article",
          [],
          id,
          true,
        );
    }
  } else if (kind === "commentary") add("commentary.revise", "Revise passage");
  else if (kind === "sharh" || kind === "headingSharh") {
    const type = kind === "sharh" ? "hdith_sharh" : "hdith_toc_sharh";
    const t = kind === "sharh" ? "hdith_hadith_sharh" : "hdith_toc_sharh";
    const s = required(
      (await rows(`SELECT title,title_en FROM ${t} WHERE id=?`, [id]))[0],
    );
    add(type + ".title", "Explanation source", [
      value("Arabic title", s.title),
      input("pairedSharhTitle", "English title", s.title_en),
    ]);
    add(type + ".title_en", "English source title", [
      value("English title", s.title_en),
    ]);
    add(type + ".revise", "Revise explanation");
    add(type + ".delete", "Delete explanation", [], id, true);
  }
  return { actions, revision };
}

export const editorActions = Router();
editorActions.get("/:kind/:id", async (req, res) =>
  res.json(await describe(req.params.kind, req.params.id)),
);
editorActions.post("/:kind/:id", async (req, res, next) => {
  const { kind, id } = req.params;
  const { actions, revision } = await describe(kind, id);
  const action = actions.find(
    (a) => a.op === req.body?.op && a.id === req.body?.id,
  );
  if (!action) throw new HttpError(400, "Unknown editor action");
  if (revision !== req.body.revision)
    throw new HttpError(409, "The record changed. Reopen the editor.");
  if (
    req.body.original !== undefined &&
    action.fields.find((f) => f.key === "value")?.value !== req.body.original
  )
    throw new HttpError(409, "Another editor changed this field.");
  const args: Record<string, string> = {};
  for (const f of action.fields) {
    const v = req.body.values?.[f.key];
    if (
      typeof v !== "string" ||
      v.length > 1000000 ||
      (f.options &&
        (["order", "multiple"].includes(f.type || "")
          ? v.split(",").filter(Boolean)
          : [v]
        ).some((x) => !f.options!.some((o) => o.value === x)))
    )
      throw new HttpError(400, "Invalid " + f.label);
    if (
      f.type === "order" &&
      (v.split(",").length !== f.options?.length ||
        new Set(v.split(",")).size !== f.options.length)
    )
      throw new HttpError(409, "The list changed. Reopen the editor.");
    args[f.key] = v;
  }
  const op = action.op;
  if (
    op === "hadith.enrich" &&
    args.hdithUrl &&
    !/^https:\/\/(?:www\.)?hdith\.com\//i.test(args.hdithUrl)
  )
    throw new HttpError(400, "Enter an hdith.com URL");
  let target = action.id;
  if (args.reference !== undefined) {
    const match = args.reference.trim().match(/^([^:/\s]+):([^:/\s]+)$/);
    if (!match)
      throw new HttpError(400, "Enter a book and number, such as bukhari:100");
    const selectedId = req.body.referenceId;
    if (selectedId !== undefined && !positive(selectedId))
      throw new HttpError(400, "Invalid source hadith");
    const matches = await rows(
      "SELECT h.id FROM hadiths h JOIN books b ON b.id=h.bookId WHERE b.type='hadith' AND b.virtual=0 AND b.alias=? AND h.num=?" +
        (selectedId === undefined ? "" : " AND h.id=?"),
      selectedId === undefined
        ? [match[1], match[2]]
        : [match[1], match[2], selectedId],
    );
    if (matches.length !== 1)
      throw new HttpError(400, "Select an exact source hadith");
    args.value = String(matches[0].id);
    if (op.startsWith("hadiths_sim.")) {
      if (args.value === id)
        throw new HttpError(400, "Choose a different hadith");
      target += "," + args.value;
    }
  }
  if (
    req.body.sharhBookId !== undefined &&
    /^hdith_(toc_)?sharh\.(add|title|title_en)$/.test(op)
  ) {
    if (!positive(req.body.sharhBookId))
      throw new HttpError(400, "Invalid explanation book");
    args.sharhBookId = String(
      required(
        (
          await rows("SELECT id FROM books WHERE id=? AND type='sharh'", [
            req.body.sharhBookId,
          ])
        )[0],
      ).id,
    );
  }
  if (
    /^hdith_grade\.grader(_en)?$/.test(op) &&
    typeof req.body.pairedBilingualValue === "string"
  )
    args.pairedBilingualValue = req.body.pairedBilingualValue;
  const table =
    kind === "virtual"
      ? "hadiths_virtual"
      : kind === "item" &&
          ["hadith.tocId", "hadith.moveup", "hadith.movedn"].includes(op)
        ? "hadiths"
        : null;
  const virtualBook = table
    ? required((await rows(`SELECT bookId FROM ${table} WHERE id=?`, [id]))[0])
        .bookId
    : null;
  const scopeKind = op.startsWith("hdith_grade.") ? "grades" : virtualBook != null ? "book" : kind,
    scopeId = virtualBook != null ? String(virtualBook) : id;
  let relatedReports: string[] = [];
  if (["hdith_grade.grader", "hdith_grade.grader_en", "hdith_grade.delete", "hdith_grade.add"].includes(op)) {
    const [source] = op === "hdith_grade.add" ? [{grader:"محدّث", grader_source_id:null}] : await rows(
      "SELECT grader,grader_source_id FROM hdith_hadith_grades WHERE id=?", [action.id]);
    if (source) {
      const newName = op === "hdith_grade.grader" ? args.value : args.pairedBilingualValue;
      const labels = [...new Set([source.grader, newName].filter(Boolean))];
      relatedReports = await affectedGradeReports("grader", labels,
        source.grader_source_id == null ? [] : [source.grader_source_id]);
    }
  }
  if (op.startsWith("hadiths_sim.") && args.value)
    relatedReports.push(args.value);
  if (op === "hadiths_sim.delall") {
    const candidates = await rows(
      "SELECT hadithId2 id FROM hadiths_sim_candidates WHERE hadithId1=? UNION SELECT hadithId1 FROM hadiths_sim_candidates WHERE hadithId2=?",
      [id, id],
    );
    for (const row of candidates) relatedReports.push(String(row.id));
  }
  if (kind === "virtual") {
    if (positive(revision)) relatedReports.push(revision);
    if (args.reference) relatedReports.push(args.value);
  }
  const before = await editScope(scopeKind, scopeId, true, relatedReports);
  const { withIndexIntent, runEditIndex } = await import(
    "../search/contentIndex.js"
  );

  if (op.startsWith("structure.")) {
    const command = op.slice(10);
    req.url = "/book-toc/" + id;
    req.body = {
      ...args,
      id: args.itemId || args.headingId,
      revision,
      action: command.startsWith("add") ? "add" : command,
      level: Number(command.slice(-1)),
    };
  } else if (op.startsWith("newCommentary.")) {
    if (
      ![args.surah, args.start, args.end].every(positive) ||
      Number(args.surah) > 114 ||
      Number(args.end) < Number(args.start)
    )
      throw new HttpError(400, "Invalid ayah range");
    const book = required(
      (
        await rows("SELECT alias FROM books WHERE id=? AND source='local'", [
          id,
        ])
      )[0],
    );
    const end = await rows("SELECT id FROM hadiths WHERE bookId=0 AND num=?", [
      args.surah + ":" + args.end,
    ]);
    if (!end.length) throw new HttpError(400, "Last ayah unavailable");
    req.url =
      "/new-commentary," +
      [book.alias, args.surah, args.start, args.end].join(",") +
      "/commentary." +
      (op.endsWith(".en") ? "text_en" : "text");
    req.body = { value: args.value };
  } else {
    req.url = "/" + target + "/" + op;
    req.body = {
      ...args,
      value: args.value ?? (Object.keys(args).length ? args : ""),
      expectedOriginalId: kind === "virtual" ? revision : undefined,
    };
  }
  // The shared update router can stream whitespace during AI revisions. Keep its
  // final status envelope until the IslamDB search generation is also updated.
  const { result, id: job } = await withIndexIntent(
    { kind: scopeKind, id: scopeId, relatedReports },
    before,
    () => readerUpdate(req, res),
  );
  if (kind === "book") await refreshBookCatalog();
  if (op.startsWith("toc."))
    shared("./lib/QuranTocSubdivisions").invalidateAll();
  const indexed = await runEditIndex(job);
  res.status(Number(result.code) || 500).json({
    ...result,
    refreshPending: !indexed || result.refreshPending,
    ...(!indexed &&
      result.code === 200 && {
        message: "Saved. Search reindex queued for retry.",
      }),
  });
});

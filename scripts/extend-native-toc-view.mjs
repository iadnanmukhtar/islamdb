// Run once after native-heading-depth.sql, before writing any level-four headings.
// Preserve edition-specific branches, grants, definer and security of the installed view.
import assert from "node:assert/strict";
import mysql from "mysql2/promise";
import { connection } from "./config.ts";

const db = await mysql.createConnection(connection);
try {
  const [fields] = await db.query("SHOW COLUMNS FROM v_toc");
  if (!fields.some(f => f.Field === "h4")) {
    const [[view]] = await db.query("SHOW CREATE VIEW v_toc");
    const original = view["Create View"];
    const boundary = original.indexOf(" AS select ");
    assert.ok(boundary > 0);
    const header = original.slice(0, boundary).replace(/^CREATE /, "ALTER ");
    const path = "CONCAT(b.alias,'/original/',t.h1+0e0,'/',t.h2+0e0,'/',t.h3+0e0,'/',t.h4+0e0)";
    const groups = ["a","s","p","t"].map((alias,i) =>
      ["id","h"+(i+1),"title_en","title","intro_en","intro","start","count"]
        .map(field => alias + "." + field).join(","));
    const additions = ["hadiths","hadiths_virtual"].map((table,virtual) => `
      SELECT t.id,t.id,t.id,'toc',t.ordinal,t.level,${path},${path},
        b.id,b.ordinal,b.alias,b.shortName_en,b.shortName,b.name_en,b.name,b.author,b.virtual,
        ${groups.slice(0,3).join(",")},h.numInChapter,t.lastmod,${groups[3]}
      FROM toc t JOIN books b ON b.id=t.bookId AND b.virtual=${virtual}
      JOIN toc a ON a.bookId=t.bookId AND a.level=1 AND a.h1=t.h1
      JOIN toc s ON s.bookId=t.bookId AND s.level=2 AND s.h1=t.h1 AND s.h2=t.h2
      JOIN toc p ON p.bookId=t.bookId AND p.level=3 AND p.h1=t.h1 AND p.h2=t.h2 AND p.h3=t.h3
      LEFT JOIN ${table} h ON h.tocId=t.id AND h.num0=t.start0
      WHERE t.level=4`);
    const extra = ["h4_id","h4","h4_title_en","h4_title","h4_intro_en","h4_intro","h4_start","h4_count"];
    const base = original.slice(boundary + 4).replaceAll(" AS `lastmod` from ",
      " AS `lastmod`, " + extra.map(name => "NULL AS " + name).join(",") + " from ");
    assert.ok(base.includes("NULL AS h4_id"));
    await db.query(header + " AS " + [base, ...additions].join(" UNION ALL "));
  }
} finally {
  await db.end();
}

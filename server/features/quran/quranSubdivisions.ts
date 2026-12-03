import quranTocSubdivisions from "./services/QuranTocSubdivisions.js";
import { rows } from "../../db.js";
import { initialize } from "../study/studyGateway.js";

export async function quranSubdivisions() {
  const divisions: Record<string, any>[] =
    await rows(`SELECT t.h1 number,t.quran_subdivision kind,t.title,t.title_en,t.start,t.end
    FROM toc t JOIN books b ON b.id=t.bookId WHERE b.alias='quran' AND t.quran_subdivision IN ('juz','manzil') ORDER BY kind,t.h1`);
  if (!divisions.some((d) => d.kind === "manzil")) {
    await initialize();
    const entries = await quranTocSubdivisions.manzilRows();
    divisions.push(
      ...entries.map((entry: Record<string, any>) => ({
        ...entry,
        number: entry.num,
        kind: "manzil",
      })),
    );
  }
  return divisions;
}

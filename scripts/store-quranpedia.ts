// Import validated source records atomically. Run the calling importer with node --import tsx.
import assert from "node:assert/strict";
import mysql, { type RowDataPacket } from "mysql2/promise";
import { connection } from "./config.ts";

export async function publish(dataset: string, metadata: object, records: Record<string,unknown>) {
  const values = Object.entries(records);
  assert(values.length && !Object.hasOwn(records, "@"));
  if (!process.argv.includes("--apply")) {
    console.log(dataset, values.length, "validated. Use --apply to publish.");
    return;
  }
  const db = await mysql.createConnection({...connection, charset:"utf8mb4"});
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS quranpedia_records (
      dataset VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      reference VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      payload JSON NOT NULL,
      PRIMARY KEY(dataset,reference)
    ) ENGINE=InnoDB`);
    const lock = "quranpedia:" + dataset;
    const [[{ acquired }]] = await db.execute<RowDataPacket[]>("SELECT GET_LOCK(?,10) acquired",[lock]);
    assert.equal(Number(acquired), 1);
    await db.beginTransaction();
    await db.execute("DELETE FROM quranpedia_records WHERE dataset=?", [dataset]);
    const entries = [["@",metadata],...values];
    for (let i=0;i<entries.length;i+=200) {
      await db.query("INSERT INTO quranpedia_records (dataset,reference,payload) VALUES ?", [
        entries.slice(i,i+200).map(([key,value])=>[dataset,key,JSON.stringify(value)])
      ]);
    }
    const [saved] = await db.execute<RowDataPacket[]>("SELECT reference,payload FROM quranpedia_records WHERE dataset=?", [dataset]);
    assert.equal(saved.length, values.length+1);
    for (const {reference,payload} of saved)
      assert.deepStrictEqual(payload, reference === "@" ? metadata : JSON.parse(JSON.stringify(records[reference])), dataset+" "+reference);
    await db.commit();
    console.log(dataset, values.length, "verified");
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    await db.end();
  }
}

export function groupGloss(data: {ref:string}[]) {
  const groups: Record<string,object[]> = {};
  for (const {ref,...entry} of data) (groups[ref] ??= []).push(entry);
  return groups;
}

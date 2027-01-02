import { pool } from "./db.js";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { QueryValues } from "mysql2";

export interface EditQueries {
  rows<Row extends RowDataPacket = RowDataPacket>(sql: string, values?: QueryValues): Promise<Row[]>;
  write(sql: string, values?: QueryValues): Promise<ResultSetHeader>;
}

export function editQueries(connection: import("mysql2/promise").PoolConnection): EditQueries {
  return {
    rows: async <Row extends RowDataPacket>(sql: string, values?: QueryValues) => (await connection.query<Row[]>(sql, values))[0],
    write: async (sql, values) => (await connection.query<ResultSetHeader>(sql, values))[0],
  };
}

export async function editTransaction<T>(work: (queries: EditQueries) => Promise<T>, lock?: string) {
  const connection = await pool.getConnection();
  let locked = false;
  try {
    if (lock) {
      const [rows] = await connection.query<RowDataPacket[]>("SELECT GET_LOCK(?,30) AS acquired", [lock]);
      locked = Number(rows[0]?.acquired) === 1;
      if (!locked) throw new Error("Unable to lock " + lock);
    }
    await connection.beginTransaction();
    const result = await work(editQueries(connection));
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    try {
      if (locked) await connection.query("SELECT RELEASE_LOCK(?)", [lock]);
      connection.release();
    } catch (error) { connection.destroy(); throw error; }
  }
}

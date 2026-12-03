import mysql from "mysql";
import { pool } from "../../../db.js";
import type { RowDataPacket, ResultSetHeader } from "mysql2";
export type Row = Omit<RowDataPacket, "constructor">;
export type Id = string | number;
export async function write(sqlText: string) {
  const [result] = await pool.query<ResultSetHeader>(sqlText);
  return { ...result, message: result.info };
}

export function sql(s: unknown) {
  if (s) {
    if (s == "…") return null;
    s = String(s)
      .replace(/\u200f/g, "")
      .trim();
    return mysql.escape(s);
  }
  return null;
}

export function sqlPreserveWhitespace(s: unknown) {
  if (s === undefined || s === null || s === "…") return null;
  s = (s + "").replace(/\u200f/g, "");
  return mysql.escape(s);
}

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import mysql, { type RowDataPacket } from "mysql2/promise";

const uri = process.env.ISLAMDB_MYSQL_URL;
const settingsPath =
  process.env.ISLAMDB_SETTINGS || join(homedir(), ".hadithdb/settings.json");
export const settings = existsSync(settingsPath)
  ? JSON.parse(readFileSync(settingsPath, "utf8"))
  : {};
const connection = uri ? { uri } : settings.mysql?.connection;
if (!connection)
  throw new Error("Configure ISLAMDB_MYSQL_URL or ISLAMDB_SETTINGS");
export const pool = mysql.createPool({
  ...connection,
  connectionLimit: 6,
  timezone: "Z",
  // Match corpus text columns when domain queries combine textual references and numeric IDs.
  charset: "utf8mb4_unicode_ci",
  supportBigNumbers: true,
  bigNumberStrings: true,
  typeCast(field: { name: string }, next: () => unknown) {
    // The shared Drive stores expect GET_LOCK's acquisition flag as a number.
    // mysql2 otherwise returns "1" for this BIGINT and the holder skips RELEASE_LOCK.
    if (field.name === "acquired") {
      const flag = next();
      return flag == null ? flag : Number(flag);
    }
    // Community uses these EXISTS columns as flags. Keep BIGINT record IDs as strings.
    if (field.name === "is_hadith_activity" || field.name === "is_blog")
      return Number(next()) === 1;
    return next();
  },
  multipleStatements: false,
});

export async function rows(
  sql: string,
  params: (string | number | null)[] = [],
) {
  return (await pool.execute<RowDataPacket[]>(sql, params))[0];
}
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export function required<T>(value: T | null | undefined): T {
  if (value == null) throw new HttpError(404, "Resource not found");
  return value;
}
export function integer(value: unknown, min: number, max: number) {
  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value) ||
    Number(value) < min ||
    Number(value) > max
  )
    throw new HttpError(400, "Integer parameter outside the supported range");
  return Number(value);
}
export interface Page {
  passage?: string;
  requestedOffset?: number;
  explicitLimit?: boolean;
  size: number;
  offset: number;
}
export function pageOf(query: Record<string, unknown>): Page {
  return {
    size: integer(query.limit ?? "25", 1, 100),
    offset: integer(query.offset ?? "0", 0, 1000000),
  };
}
export async function list(
  sql: string,
  params: (number | string)[],
  page: Page,
) {
  const data = await rows(
    sql + " LIMIT " + (page.size + 1) + " OFFSET " + page.offset,
    params,
  );
  return {
    items: data.slice(0, page.size),
    nextOffset: data.length > page.size ? page.offset + page.size : null,
  };
}

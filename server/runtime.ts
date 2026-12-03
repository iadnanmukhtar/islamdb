import { runReaderQuery } from "./features/quran/tafsirCapacity.js";
import type { Surah } from "./features/quran/services/Surahs.js";
import config from "../scripts/config.js";
import type { RowDataPacket } from "mysql2";
import type { Pool } from "mysql2/promise";
import type { Library } from "./features/library/services/Model.js";

class CatalogRuntime {
  readonly settings = config.settings;
  private pool?: Pool;

  connect(pool: Pool) { this.pool = pool; }

  private get connection() {
    if (!this.pool) throw new Error("The corpus database has not been initialized");
    return this.pool;
  }

  get dbPool() { return this.connection.pool; }

  query = async <Row extends RowDataPacket = RowDataPacket>(sql: string) =>
    (await runReaderQuery(() => this.connection.query<Row[]>(sql)))[0];

  books: Omit<RowDataPacket, "constructor">[] = [];
  booksByAlias = new Map<string, RowDataPacket>();
  bookCatalog: Omit<RowDataPacket, "constructor">[] = [];
  booksByModel = new Map<string, Omit<RowDataPacket, "constructor">[]>();
  commentaries: Omit<RowDataPacket, "constructor">[] = [];
  commentariesByAlias = new Map<string, Omit<RowDataPacket, "constructor">[]>();
  readonly surahs: Surah[] = [];
  tafsirAppAliases = new Set<string>();
  tafsirCarouselBooks?: Omit<RowDataPacket,"constructor">[] | null;
  tafsirFirstPassages?: Map<string, Promise<{ surah: number; ayah: number } | null>> | null;
  library?: Library;
  grades?: RowDataPacket[];
  graders?: RowDataPacket[];
  tags?: RowDataPacket[];
}

export default new CatalogRuntime();

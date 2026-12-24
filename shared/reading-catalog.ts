import type { Riwayah } from "./riwayat.js";

export type ReadingName = { key: string; name: string; arabic: string };
export type Transmission = ReadingName & { reader: string; narrator: string; id: Riwayah };
export type ReadingCatalog = {
  regions: (ReadingName & { teachers: (ReadingName & {
    readings: (ReadingName & { id: Riwayah })[];
  })[] })[];
  transmissions: Record<number, Transmission>;
  dictionary: { id: number; name: string; name_en: string };
};

export const readingNameKey = /^(?:region|reader|narrator|audio)-[a-z0-9-]{1,48}$/;

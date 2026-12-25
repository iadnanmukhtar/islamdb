import { load, type Row } from "../../shared/data";

export const defaultTafsir = "mokhtasar";
const key = "hadithdb_quran_tafsir_alias";

export async function tafsirPassageBooks(): Promise<Row[] | null> {
  try {
    const { books } = await load("/catalog/tafsir");
    return books.filter((book: Row) => book.type === "tafsir");
  } catch {
    return null;
  }
}

export function selectedTafsir() {
  const alias =
    sessionStorage.getItem(key) ||
    sessionStorage.getItem("quranTafsirAlias") ||
    defaultTafsir;
  // Maʿānī and Gharib moved into the dictionary. Neither can serve a Tafsir passage.
  if (alias === "khadiri" || alias === "maani" || alias === "quran-dictionary") {
    rememberTafsir(defaultTafsir);
    return defaultTafsir;
  }
  return alias;
}

export function rememberTafsir(alias: string) {
  sessionStorage.setItem(key, alias);
}

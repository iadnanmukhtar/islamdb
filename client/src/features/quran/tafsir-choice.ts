export const defaultTafsir = "mokhtasar";
const key = "hadithdb_quran_tafsir_alias";

export function selectedTafsir() {
  return (
    sessionStorage.getItem(key) ||
    sessionStorage.getItem("quranTafsirAlias") ||
    defaultTafsir
  );
}

export function rememberTafsir(alias: string) {
  sessionStorage.setItem(key, alias);
}

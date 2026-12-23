export function migrateWarshScript(params: URLSearchParams) {
  if (params.get("script") !== "warsh") return false;
  params.delete("script");
  params.set("riwayah", "warsh");
  return true;
}

export const sessionKey = "islamdb-session";

// Embedded readers can be denied access to the browser storage objects.
export function browserStorage(kind: "localStorage" | "sessionStorage") {
  try {
    return window[kind];
  } catch {
    return undefined;
  }
}

export function readerEditMode() {
  return browserStorage("localStorage")?.getItem("hadithdb_edit_mode") === "1";
}

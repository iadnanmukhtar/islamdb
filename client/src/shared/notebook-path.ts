export const notebookPath = /^\/(?:quran\/)?notebook(?:\/app)?\/?$/;

export function isNotebookApp(path: string) {
  return notebookPath.test(path) && path.endsWith("/app");
}

export function notebookBase(path: string) {
  return path.startsWith("/quran/") ? "/quran/notebook" : "/notebook";
}

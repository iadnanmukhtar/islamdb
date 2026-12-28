import { isQuranPath } from "./site-brand";

export const notebookPath = /^\/(?:quran\/)?notebook(?:\/app)?\/?$/;

export function isNotebookApp(path: string) {
  return notebookPath.test(path) && path.endsWith("/app");
}

export function notebookBase(path: string) {
  return isQuranPath(path) ? "/quran/notebook" : "/notebook";
}

export function notebookAppHref(path: string) {
  return notebookBase(path) + "/app";
}

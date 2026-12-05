import { auth, json } from "../../shared/data";
import { editNotice } from "./save-notices";

export async function writePublishedContent(label: string, path: string, method: string, body?: unknown) {
  if (!auth()?.admin) return json(path, method, body);
  const subject = { label, record: path };
  try {
    const result = await json(path, method, body);
    editNotice(subject, method === "DELETE" ? "Deleted" : "Saved");
    return result;
  } catch (error) {
    editNotice(subject, (error as Error).message, true);
    throw error;
  }
}

import { createHash } from "node:crypto";
import type { GharibEntry } from "../../../shared/gharib.js";

export function glossKey(entry: GharibEntry) {
  const key = createHash("sha256")
    .update(JSON.stringify([entry.book, entry.word, entry.text, entry.meaning]))
    .digest("hex")
    .slice(0, 20);
  return "gloss_" + entry.ref.replace(":", "_") + "_" + key;
}

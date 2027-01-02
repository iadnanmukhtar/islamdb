import { rows } from "../../db.js";
import { emptyEditScope, type EditScope } from "./editScope.js";

const bodyFields: Record<string, readonly string[]> = {
  studyNote: ["content"],
  irab: ["content","notes"],
  sharh: ["text"], headingSharh: ["text"], commentary: ["text", "footnotes"],
  item: ["title", "body", "chain", "footnote", "note"], ayah: ["body", "body_ar_alt", "body_indopak", "body_warsh", "footnote"],
  virtual: ["note"], heading: ["intro"],
};
export function readableBody(kind: string, record: Record<string, unknown>) {
  const prefix = kind === "heading" ? "intro" : "text";
  return [prefix, prefix + "_en"].some(key => String(record[key] ?? "").trim());
}

export function bodyOnly(kind: string, fields: string[]) {
  return fields.length > 0 && fields.every(field => bodyFields[kind]?.includes(field.replace(/_en$/, "")));
}
export function isBodyRevision(kind: string, operation: string) {
  return (kind === "item" && operation === "hadith.revise") ||
    (kind === "heading" && operation === "toc.revise") ||
    (["sharh", "headingSharh", "commentary"].includes(kind) && operation.endsWith(".revise"));
}
export function bodyEditTags(kind: string, id: string) {
  return kind === "ayah" ? ["item:" + id, "quran:scripts"] : [kind + ":" + id];
}
export async function bodyIndexScope(kind: string, id: string) {
  const scope = emptyEditScope();
  switch (kind) {
    case "item":
      // Refresh reader snapshots for each compilation that uses this text.
      scope.virtual = (await rows("SELECT id FROM hadiths_virtual WHERE hadithId=?", [id])).map(row => String(row.id));
      scope.record = [id];
      break;
    case "ayah": scope.record = [id]; break;
    case "heading": scope.intro = [id]; break;
    case "studyNote": case "irab": case "sharh": case "headingSharh": case "commentary": case "virtual": scope[kind] = [id]; break;
    default: throw Error("Unknown body edit " + kind);
  }
  return scope;
}

// Only producers that know the changes are text-only may opt in. An
// unmarked scope with the same IDs could describe a structural edit.
export function batchBodyTags(scope: EditScope & { bodyBatch?: boolean }) {
  if (scope.bodyBatch !== true || scope.books.length || scope.sharh.length ||
      scope.headingSharh.length || scope.commentary.length || scope.irab?.length ||
      scope.studyNote?.length) return undefined;
  const tags = [
    ...scope.record.map(id => "item:" + id),
    ...scope.virtual.map(id => "virtual:" + id),
    ...scope.intro.map(id => "heading:" + id),
  ];
  return tags.length ? tags : undefined;
}

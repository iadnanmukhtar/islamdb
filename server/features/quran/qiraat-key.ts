import { createHash } from "node:crypto";

// A reimport that changes a rule must fall back until it is checked again.
export function ruleKey(entry: {word:string; sections:{label:string; lines:string[]}[]}) {
  return createHash("sha256").update(JSON.stringify([entry.word,
    entry.sections.map(s => [s.label, s.lines])])).digest("base64url");
}

import { temporaryDurations } from "./reader-cache-policy.js";
import { createHash } from "node:crypto";
import policyFile from "./cache-policy/reader-cache-policy.json" with { type: "json" };

if (policyFile.version !== 2) throw Error("Unsupported reader cache policy version");

type Rule = {content: string; policy: string; type?: string; payload?: string; count?: number};
function retentionRule(key: string, rule: Rule) {
  const {content, policy, type, payload, count} = rule;
  const supported = policy === "dynamic" || type === "reserved" && policy === "cdn" ||
    (type === "reserved" || type === "scheduled") && policy === "browser, server" && payload === "json" ||
    type === "temporary" && temporaryDurations(policy);
  if (!content || !supported || type === "scheduled" && key !== "hadith.sunnah_of_the_day")
    throw Error("Unsupported reader cache assignment for " + key);
  if (count !== undefined && (!Number.isSafeInteger(count) || count < 1))
    throw Error("Invalid count for " + key);
  return {policy, type, payload, count};
}

const {assignments} = policyFile;
if (assignments.else.type !== "temporary") throw Error("The reader policy requires a temporary fallback");
if (!assignments["community.articles_latest"].count || !assignments["community.blog"].count)
  throw Error("The reader policy requires both article counts");

// Only operational fields participate in cache identities. Editing descriptions
// preserves existing SQLite entries and offline copies in IndexedDB.
export const retentionAssignments = Object.fromEntries(Object.entries(assignments)
  .map(([key, rule]) => [key, retentionRule(key, rule)]));
export const readerPolicyRevision = createHash("sha256").update(JSON.stringify(retentionAssignments)).digest("hex").slice(0, 16);

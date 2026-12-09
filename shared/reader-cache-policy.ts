import policyFile from "./cache-policy/reader-cache-policy.json" with { type: "json" };
import settings from "./cache-policy/reader-cache-settings.json" with { type: "json" };

const {assignments} = policyFile;
export const readerCachePolicy = { ...settings, ...policyFile };
export type Content = keyof typeof assignments;
export function temporaryDurations(policy: string) {
  const match = /^(?:browser ([1-9]\d*)h, )?server ([1-9]\d*)h$/.exec(policy);
  if (!match) return;
  const browserMs = Number(match[1] ?? 0) * 3_600_000;
  const serverMs = Number(match[2]) * 3_600_000;
  if (Number.isSafeInteger(browserMs) && Number.isSafeInteger(serverMs)) return {browserMs, serverMs};
}
export function serverLifetime(content: Content) {
  return temporaryDurations(assignments[content].policy)?.serverMs;
}
export function temporaryBrowserHeader(content: Content) {
  const browserMs = temporaryDurations(assignments[content].policy)?.browserMs;
  return browserMs ? `private, max-age=${browserMs / 1000}, must-revalidate` : "private, no-store";
}
export const temporaryLifetime = serverLifetime("else")!;
export function contentBucket(content: Content) {
  const rule = assignments[content];
  if (rule.policy === "dynamic") return "dynamic";
  if (rule.policy !== "browser, server") return "lru";
  return "type" in rule && rule.type === "scheduled" ? "daily" : "static";
}

import policy from "./cache-policy/reader-cache-policy.json" with { type: "json" };

export const readerCachePolicy = policy;
type Content = keyof typeof policy.contentBuckets;
export type ReaderBucket = "lru" | "static" | "daily";

for (const [content, bucket] of Object.entries(policy.contentBuckets)) {
  const pinned = content === "sunnahOfTheDayAndLinkedHadith" ? "daily" : "static";
  if (bucket !== "lru" && bucket !== pinned)
    throw new Error(`Invalid reader cache bucket for ${content}: expected lru or ${pinned}`);
}
for (const [name, value] of Object.entries({
  ...policy.buckets.lru, revalidateAfterMinutes: policy.browser.revalidateAfterMinutes,
  tajwidFreshHours: policy.browser.tajwidFreshHours,
})) {
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`Reader cache policy requires a positive integer for ${name}`);
}

export function contentBucket(content: Content): ReaderBucket {
  return policy.contentBuckets[content] as ReaderBucket;
}

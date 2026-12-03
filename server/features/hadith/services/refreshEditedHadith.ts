import Books from "../../library/services/Books.js";
import Utils from "../../reader/services/Utils.js";
import RuntimeRefresh from "../../reader/services/RuntimeRefresh.js";
import translationRecords from "./translationRecords.js";
import VirtualHadithSnapshot from "./VirtualHadithSnapshot.js";

export async function refreshEditedHadith(
  hadithId: string | number,
  options: { refreshSnapshot?: boolean } = {},
) {
  const item = await translationRecords.byId(
    Number.parseInt(String(hadithId), 10),
  );
  if (!item) return;
  await Books.touchBookContentLastmodById(item.book_id);
  // Refresh virtual copies before a reader can cache the newly edited passage.
  if (options.refreshSnapshot !== false)
    await VirtualHadithSnapshot.refreshHadith(hadithId);
  await Utils.flushCacheContaining(`${item.book_alias}:${item.num}`);
  await RuntimeRefresh.publish({ invalidateLocal: true });
}

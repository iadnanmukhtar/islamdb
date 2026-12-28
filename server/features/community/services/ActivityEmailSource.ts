import Source from "./CommunityActivitySource.js";
import contentIdentity from "../../notebook/services/ContentIdentity.js";
import runtime from "../../../runtime.js";

async function describe(payload: {type?: string; hadithId?: number | string; targetId?: number | string; ref?: string}) {
  const row = {type:payload.type || 'hadith', hadithId:payload.hadithId || payload.targetId || null, ref_num:payload.ref};
  const source = await Source.resolve(row);
  const subject = contentIdentity.subject(source);
  const site = runtime.settings.site;
  const url = new URL(source.url, source.url.startsWith('/quran/') ? (site.quranUrl || site.url) : site.url).href;
  return {...source, referenceLabel: source.reference, subject, url};
}
export default {describe};

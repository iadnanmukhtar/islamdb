import Source from "./CommunityActivitySource.js";
import contentIdentity from "../../notebook/services/ContentIdentity.js";
import runtime from "../../../runtime.js";

async function describe(payload: {type?: string; hadithId?: number | string; targetId?: number | string; ref?: string}) {
  const row = {type:payload.type || 'hadith', hadithId:payload.hadithId || payload.targetId || null, ref_num:payload.ref};
  const source = await Source.resolve(row);
  const identity = contentIdentity;
  const referenceLabel = identity.readableReference(source.reference);
  const subject = identity.subject({...source, reference: referenceLabel});
  const site = runtime.settings.site;
  const path = source.url || (source.reference ? '/' + source.reference : '/community');
  const url = new URL(path, row.type === 'toc' ? (site.quranUrl || site.url) : site.url).href;
  return {...source, referenceLabel, subject, url};
}
export default {describe};

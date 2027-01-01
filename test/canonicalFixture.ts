import test, { type TestContext } from "node:test";
import { readFileSync } from "node:fs";

type Fixture = {
  topics: { id: string; parent: string | null; title: string; title_en: string }[];
  sources: Record<string, Record<string, number[]>>;
};

// The release audit runs these same tests with a freshly exported crosswalk.
export const snapshot = process.env.ISLAMDB_TOC_SNAPSHOT;
export const data: Fixture = snapshot ? JSON.parse(readFileSync(snapshot, "utf8")) : {
  topics: [
    { id: "faith", title: "الْإِيمَانُ وَالْغَيْبُ", parent: null, title_en: "Faith and the unseen" },
    { id: "belief", title: "الْإِيمَانُ وَشُعَبُهُ", parent: "faith", title_en: "Faith and its branches" },
    { id: "hypocrisy", title: "الْكُفْرُ وَالنِّفَاقُ", parent: "belief", title_en: "Disbelief and hypocrisy" },
    { id: "prayer", title: "الصَّلَاةُ وَالْمَسَاجِدُ", parent: null, title_en: "Prayer and mosques" },
    { id: "worship", title: "أَحْكَامُ الصَّلَاةِ وَالْجَمَاعَةِ", parent: "prayer", title_en: "Prayer rules and congregation" },
    { id: "lead", title: "صَلَاةُ الْجَمَاعَةِ وَالْإِمَامَةُ", parent: "worship", title_en: "Congregational prayer and leadership" },
    { id: "straightening-rows", title: "تَسْوِيَةُ الصُّفُوفِ", parent: "lead", title_en: "Straightening the rows" },
    { id: "row-gaps", title: "سَدُّ الْفُرَجِ فِي الصُّفُوفِ", parent: "lead", title_en: "Closing gaps in the rows" },
  ],
  sources: {
    bukhari: { "straightening-rows": [28316] },
    mishkat: { "straightening-rows": [168078] },
    shamail: { belief: [1] },
    "ahmad-zuhd": { faith: [2] },
  },
};

export function canonicalTest(name: string, run: (t: TestContext) => Promise<void> | void) {
  return test(name, async t => {
    const { buildCanonicalModel, withCanonicalModel } = await import("../server/features/library/canonicalModel.js");
    const model = buildCanonicalModel(data.topics, Object.keys(data.sources), "fixture");
    return withCanonicalModel(() => run(t), model);
  });
}

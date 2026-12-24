import test from "node:test";
import assert from "node:assert/strict";
import { additionalNotes, indexExcerpts } from "../server/features/quran/qiraat-excerpts.js";
import { readerResponseTags } from "../shared/reader-body-tags.js";
import book from "../server/features/quran/qiraat-notes.json" with {type:"json"};

test("page 10 joins continuation lines and keeps secondary comparisons out of other ayahs", () => {
  const notes = indexExcerpts(book.pages[9], [
    {ref:"2:62:7",text:"والصابئين"}, {ref:"2:65:11",text:"قردة"}, {ref:"2:65:12",text:"خاسئين"},
    {ref:"2:67:7",text:"يأمركم"}, {ref:"2:67:13",text:"هزوا"},
  ]);
  assert.equal(notes.get("2:62:7")?.length,1);
  assert.match(notes.get("2:65:12")![0].text,/لحمزة كالوقف/);
  assert.match(notes.get("2:67:13")![0].summary!,/تميم/);
  assert.equal(notes.get("2:67:7")![0].summary,undefined);
});

test("page edits supersede print and ambiguous words stay on the page", () => {
  const words = [{ref:"2:67:7",text:"يأمركم"},{ref:"2:68:1",text:"يأمركم"}];
  const page = {...book.pages[9],markdown:"(يأمركم) مثال"};
  assert.equal(indexExcerpts(page,words).size,0);
  page.markdown = "٦٧ - (يأمركم) مثال\n٦٧ - (يأمركم) مثال";
  const notes = indexExcerpts(page,words);
  assert.deepEqual([...notes.keys()],["2:67:7"]);
  assert.equal(notes.get("2:67:7")!.length,1);
  assert.equal(additionalNotes(notes.get("2:67:7")!,["مثال"]).length,0);
  assert.equal(additionalNotes(notes.get("2:67:7")!,["مِثال"]).length,1);
  assert.ok(readerResponseTags("/reader/quran/qiraat/2/67/67",{pages:[10]}).includes("qiraat:page:10"));
});

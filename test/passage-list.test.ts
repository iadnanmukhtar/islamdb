import assert from "node:assert/strict";
import test from "node:test";
import { parsePassageList, passageList } from "../client/src/features/admin/passage-list.js";
import { passageTitleLimit, validatePassages, type PassageHeading } from "../shared/quran-passages.js";

const draft = {
  first: 1, last: 286,
  headings: [
    { id: "126001", level: 2, start: 1, end: 7, title: "البداية", title_en: "Opening" },
    { id: "126002", level: 3, start: 1, end: 5, title: "هُدًى", title_en: "Guidance" },
    { id: "126003", level: 3, start: 6, end: 7, title: "الإيمان", title_en: "Faith" },
    { id: "126004", level: 2, start: 8, end: 286, title: "الآيات", title_en: "Signs" },
  ] satisfies PassageHeading[],
};
const [parent, first, second, last] = draft.headings;

test("Markdown exposes only starts and literal English titles, including the opening 1:0", () => {
  const opening = {
    first: 0, last: 7,
    headings: [
      { id: "900001", level: 2, start: 0, end: 7, title: "الْفَاتِحَةُ", title_en: 'Opening: "A & B" #1' },
      { id: "900002", level: 3, start: 0, end: 0, title: "الاستعاذة", title_en: "1:0 — Seeking refuge" },
      { id: "new-9", level: 3, start: 1, end: 7, title: "الحمد", title_en: "" },
    ] satisfies PassageHeading[],
  };
  const text = passageList(opening.headings);
  assert.equal(text, '- 0 Opening: "A & B" #1\n  - 0 1:0 — Seeking refuge\n  - 1');
  assert.deepEqual(parsePassageList(text, opening).headings, opening.headings);
  assert.throws(() => parsePassageList("- 1 Opening", opening), /Line 1/);
});

test("indented lists infer both levels and every inclusive end, with optional # and blank lines", () => {
  for (const indent of ["  ", "\t", "    "]) {
    const text = ["#", "", "- 1 Section title", indent + "- 1 Passage title", indent + "- 6 Passage title",
      "- 11 Section title", indent + "- 11 Passage title", indent + "- 16 Passage title"].join("\r\n");
    const { headings, lines } = parsePassageList(text, { first: 1, last: 20, headings: [] });
    assert.deepEqual(lines, [3, 4, 5, 6, 7, 8]);
    assert.deepEqual(headings.map(h => [h.level, h.start, h.end]), [
      [2, 1, 10], [3, 1, 5], [3, 6, 10], [2, 11, 20], [3, 11, 15], [3, 16, 20],
    ]);
    assert.equal(validatePassages(headings, 1, 20), "");
    assert.deepEqual(parsePassageList(passageList(headings), { first: 1, last: 20, headings }).headings, headings);
  }
});

test("an existing English title that resembles a range stays intact during unrelated edits", () => {
  const saved = { ...draft, headings: [{ ...parent, title_en: "– 7 lessons" }, first, second, last] };
  const text = passageList(saved.headings).replace("Guidance", "Guidance and mercy");
  assert.deepEqual(parsePassageList(text, saved).headings[0], saved.headings[0]);
});

test("omitting titles keeps existing titles while new untitled headings block saving", () => {
  assert.deepEqual(parsePassageList("- 1\n  - 1\n  - 6\n- 8", draft).headings, draft.headings);
  const { headings } = parsePassageList("- 1\n  - 1\n  - 5\n- 8\n- 286", draft);
  assert.deepEqual(headings.slice(0, 4), [parent, { ...first, end: 4 }, { ...second, start: 5 }, { ...last, end: 285 }]);
  assert.match(headings[4].id, /^new-\d+$/);
  assert.deepEqual(headings[4], { id: headings[4].id, level: 2, start: 286, end: 286, title: "", title_en: "" });
  assert.match(validatePassages(headings, 1, 286), /title/);
});

test("simultaneous title and start edits keep identities and hidden Arabic without mutating the draft", () => {
  const original = structuredClone(draft);
  const { headings } = parsePassageList("- 1 Opening\n  - 1 Guidance\n  - 5 Belief\n- 9 The signs", draft);
  assert.deepEqual(headings, [
    { ...parent, end: 8 }, { ...first, end: 4 },
    { ...second, start: 5, end: 8, title_en: "Belief" }, { ...last, start: 9, title_en: "The signs" },
  ]);
  assert.deepEqual(draft, original);
});

test("editing multiple boundaries and titles together keeps the matched siblings and their Arabic", () => {
  const third = { ...second, id: "126005", start: 6, title_en: "Signs of faith", title: "آيات الإيمان" };
  const headings = [parent, { ...first, end: 2 }, { ...second, start: 3, end: 5 }, third, last];
  const { headings: result } = parsePassageList("- 1 Opening\n  - 1 Guidance\n  - 4 Belief\n  - 7 Trust\n- 8 Signs",
    { ...draft, headings });
  assert.deepEqual(result, [parent, { ...first, end: 3 }, { ...second, start: 4, end: 6, title_en: "Belief" },
    { ...third, start: 7, title_en: "Trust" }, last]);
});

test("reordering or moving a passage keeps its identity and Arabic title", () => {
  const reordered = parsePassageList("- 1 Opening\n  - 1 Faith\n  - 3 Guidance\n- 8 Signs", draft);
  assert.deepEqual(reordered.headings, [parent, { ...second, start: 1, end: 2 }, { ...first, start: 3, end: 7 }, last]);
  const { headings } = parsePassageList(`- 1 Opening
  - 1 Guidance
- 8 Signs
  - 8 A new passage
  - 10 Faith`, draft);
  assert.match(headings[3].id, /^new-\d+$/);
  assert.deepEqual(headings, [
    parent, { ...first, end: 7 }, last,
    { id: headings[3].id, level: 3, start: 8, end: 9, title: "", title_en: "A new passage" },
    { ...second, start: 10, end: 286 },
  ]);
  assert.equal(validatePassages(headings, 1, 286), "");
});

test("changing indentation promotes and demotes existing headings", () => {
  assert.deepEqual(parsePassageList("- 1\n  - 1\n- 6 Faith\n- 8", draft).headings,
    [{ ...parent, end: 5 }, first, { ...second, level: 2 }, last]);
  assert.deepEqual(parsePassageList("- 1\n  - 1\n  - 6\n  - 8", draft).headings,
    [{ ...parent, end: 286 }, first, second, { ...last, level: 3 }]);
});

test("invalid syntax, gaps, duplicate starts and out-of-bounds passages report their source line", () => {
  for (const [line, cases] of [
    [1, ["", "#", "h2: [1]", "- Missing", "- 1.5", "- 1-7", "- 1 – 7 Section", "  - 1",
      "- 2", "- 0", "- 1 " + "X".repeat(passageTitleLimit + 1)]],
    [2, ["- 1\n  id: 126001", "- 1\n  end: 7", "- 1\n- 287", "- 1\n  - 2", "- 1\n- 1"]],
    [3, ["- 1\n- 8\n- 6", "- 1\n- 8\n  - 7", "- 1\n  - 1\n  - 8\n- 8", "- 1\n  - 1\n  - 1",
      "- 1\n  - 1\n    - 6", "- 1\n\t- 1\n\t\t- 6"]],
    [4, ["- 1\n  - 1\n  - 10\n  - 9", "#\n\n- 1\n- 1"]],
  ] as const) {
    for (const text of cases)
      assert.throws(() => parsePassageList(text, draft), new RegExp("^Error: Line " + line + " "), text);
  }
});

import assert from "node:assert/strict";
import test from "node:test";
import { editPassages } from "../client/src/features/admin/passage-draft.js";
import { validatePassages, type PassageHeading } from "../shared/quran-passages.js";

function row(id: string, level: 2 | 3, start: number, end: number): PassageHeading {
  return { id, level, start, end, title: "عنوان " + id, title_en: "Title " + id };
}

const outline = [
  row("1", 2, 1, 7), row("2", 3, 1, 3), row("3", 3, 4, 5), row("4", 3, 6, 7),
  row("5", 2, 8, 12),
  row("6", 2, 13, 18), row("7", 3, 13, 16), row("8", 3, 17, 18),
];

// Every successful transform must leave the prior draft available for Undo
// and pass the same validator used on save once new headings are titled.
function edit(id: string, action: Parameters<typeof editPassages>[2], source = outline) {
  const prior = structuredClone(source);
  const { headings, focus } = editPassages(source, id, action);
  assert.deepEqual(source, prior);
  assert.ok(headings.some(h => h.id === focus));
  const titled = headings.map(h => h.title || h.title_en ? h : { ...h, title_en: "New heading" });
  assert.equal(validatePassages(titled, prior[0].start, prior.at(-1)!.end), "");
  return { headings, focus };
}

test("split at an H3 boundary, merge H2s and undo subsection splits without changing identity", () => {
  const split = edit("1", { kind: "split", ayah: 6, level: 2 });
  assert.equal(split.focus, "new-1");
  assert.deepEqual(split.headings.slice(0, 5), [
    row("1", 2, 1, 5), outline[1], outline[2],
    { ...row("new-1", 2, 6, 7), title: "", title_en: "" }, outline[3],
  ]);
  assert.match(validatePassages(split.headings, 1, 18), /title/);
  assert.deepEqual(edit("1", { kind: "merge" }, split.headings).headings, outline);
  const sub = edit("2", { kind: "split", ayah: 2, level: 3 });
  assert.deepEqual(edit(sub.focus, { kind: "remove" }, sub.headings).headings,
    [outline[0], row("2", 3, 1, 1), row("3", 3, 2, 5), ...outline.slice(3)]);
  assert.deepEqual(edit("2", { kind: "merge" }, sub.headings).headings, outline);
  const initial = edit("5", { kind: "subdivide" });
  assert.deepEqual(edit(initial.focus, { kind: "remove" }, initial.headings), { headings: outline, focus: "5" });
});

test("moving a parent moves the complete block, moving a child preserves its width and both titles", () => {
  const moved = edit("1", { kind: "move", target: "5", after: true });
  assert.deepEqual(moved.headings.slice(0, 5), [
    row("5", 2, 1, 5), row("1", 2, 6, 12), row("2", 3, 6, 8), row("3", 3, 9, 10), row("4", 3, 11, 12),
  ]);
  const reordered = edit("2", { kind: "move", target: "3", after: true });
  assert.deepEqual(reordered.headings.slice(1, 3), [row("3", 3, 1, 2), row("2", 3, 3, 5)]);
  const reparented = edit("4", { kind: "move", target: "5", after: false });
  assert.deepEqual(reparented.headings.slice(3, 6), [
    row("5", 2, 6, 12), outline[3], { ...outline[4], id: "new-1", level: 3 },
  ]);
  assert.deepEqual(edit("5", { kind: "resize", edge: "start", ayah: 6 }), { ...reparented, focus: "5" });
  const fromNext = edit("5", { kind: "resize", edge: "end", ayah: 16 });
  assert.deepEqual(fromNext.headings.slice(4, 7), [
    row("5", 2, 8, 16), { ...outline[4], id: "new-1", level: 3 }, outline[6],
  ]);
});

test("merging a leaf retains it as a subsection, removing it never recreates its title", () => {
  const merged = edit("1", { kind: "merge" });
  assert.deepEqual(merged.headings, [row("1", 2, 1, 12), ...outline.slice(1, 4),
    row("5", 3, 8, 12), ...outline.slice(5)]);
  assert.deepEqual(edit("5", { kind: "remove" }).headings,
    [...outline.slice(0, 4), row("6", 2, 8, 18), row("7", 3, 8, 16), outline[7]]);
  assert.deepEqual(edit("5", { kind: "remove" }, outline.slice(0, 5)).headings,
    [row("1", 2, 1, 12), outline[1], outline[2], row("4", 3, 6, 12)]);
});

test("an outer H3 edit changes the adjacent passage while an inner edit touches only siblings", () => {
  const inner = edit("2", { kind: "resize", edge: "end", ayah: 4 });
  assert.deepEqual(inner.headings, [outline[0], row("2", 3, 1, 4), row("3", 3, 5, 5), ...outline.slice(3)]);
  const edge = edit("4", { kind: "resize", edge: "end", ayah: 9 });
  assert.deepEqual(edge.headings, [
    row("1", 2, 1, 9), outline[1], outline[2], row("4", 3, 6, 9), row("5", 2, 10, 12), ...outline.slice(5),
  ]);
  const both = edit("5", { kind: "subdivide" });
  assert.deepEqual(edit("7", { kind: "resize", edge: "start", ayah: 11 }, both.headings).headings.slice(4, 8), [
    row("5", 2, 8, 10), { ...both.headings[5], end: 10 }, row("6", 2, 11, 18), row("7", 3, 11, 16),
  ]);
});

test("promoting a middle H3 preserves both sides and demoting a leaf fills the neighbouring H2", () => {
  const promoted = edit("3", { kind: "level" });
  assert.deepEqual(promoted.headings.slice(0, 5), [
    row("1", 2, 1, 3), outline[1], row("3", 2, 4, 5),
    { ...row("new-1", 2, 6, 7), title: "", title_en: "" }, outline[3],
  ]);
  const demoted = edit("5", { kind: "level" });
  assert.deepEqual(demoted.headings, [row("1", 2, 1, 12), ...outline.slice(1, 4), row("5", 3, 8, 12), ...outline.slice(5)]);
  const opening = [row("1", 2, 0, 7), row("2", 3, 0, 7)];
  const swapped = edit("2", { kind: "level" }, opening);
  assert.deepEqual(swapped.headings, [row("2", 2, 0, 7), row("1", 3, 0, 7)]);
  assert.deepEqual(edit("2", { kind: "level" }, swapped.headings).headings, opening);
});

test("invalid boundaries, empty parents and duplicate cuts are rejected without changing the draft", () => {
  const prior = structuredClone(outline);
  assert.throws(() => edit("2", { kind: "resize", edge: "start", ayah: 2 }), /fixed/);
  assert.throws(() => edit("6", { kind: "resize", edge: "end", ayah: 17 }), /fixed/);
  for (const ayah of [5, 12, 8.5, NaN])
    assert.throws(() => edit("4", { kind: "resize", edge: "end", ayah }), /at least one ayah/);
  assert.throws(() => edit("1", { kind: "split", level: 3, ayah: 6 }), /already starts/);
  const one = edit("5", { kind: "subdivide" });
  assert.throws(() => edit(one.focus, { kind: "move", target: "1", after: true }, one.headings), /empty/);
  assert.throws(() => edit("5", { kind: "remove" }, [outline[4]]), /at least one passage/);
  assert.deepEqual(outline, prior);
});

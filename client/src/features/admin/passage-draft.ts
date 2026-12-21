import type { PassageHeading as Heading } from "../../../../shared/quran-passages.js";

type Group<T = Heading> = { head: T; children: T[] };
type Edit =
  | { kind: "resize"; edge: "start" | "end"; ayah: number }
  | { kind: "move"; target: string; after: boolean }
  | { kind: "split"; ayah: number; level: 2 | 3 }
  | { kind: "level" | "merge" | "remove" | "subdivide" };

export function passageGroups<T extends Pick<Heading, "level">>(rows: T[]) {
  const groups: Group<T>[] = [];
  for (const h of rows) {
    if (h.level === 2) groups.push({ head: h, children: [] });
    else groups.at(-1)!.children.push(h);
  }
  return groups;
}

export const passageName = (h: Heading) => h.title_en || h.title || "Untitled";
export const passageRef = (s: number, h: Heading) => s + ":" + h.start + (h.end === h.start ? "" : "–" + h.end);

export function matchingPassages(groups: Group[], filter: string, surah: number) {
  const term = filter.trim().toLowerCase().replace(new RegExp("^" + surah + ":"), "");
  const found = (h: Heading) => !term || (h.title_en + " " + h.title).toLowerCase().includes(term) ||
    (/^\d+$/.test(term) && +term >= h.start && +term <= h.end);
  return groups.flatMap(({ head, children }) => {
    const visible = children.filter(found);
    return found(head) || visible.length ? [head, ...visible] : [];
  });
}

export function draftIds(rows: Heading[]) {
  let serial = Math.max(0, ...rows.filter(h => h.id.startsWith("new-")).map(h => +h.id.slice(4)));
  return () => "new-" + ++serial;
}

const width = (h: Heading) => h.end - h.start + 1;
const contains = (g: Group, id: string) =>
  g.head.id === id || g.children.some(h => h.id === id);

// Keep each moved heading's length and identity. Only the references move.
// H3s, when present, cover the parent exactly. Never move Quran text.
function renumber(groups: Group[], next: number) {
  const place = (h: Heading) => {
    const length = width(h);
    h.start = next;
    next += length;
    h.end = next - 1;
  };
  return groups.flatMap(({ head, children }) => {
    if (!children.length) place(head);
    else {
      head.start = next;
      children.forEach(place);
      head.end = next - 1;
    }
    return [head, ...children];
  });
}

function boundary(left: Heading, right: Heading, cut: number) {
  if (!left || !right || !Number.isInteger(cut) || cut <= left.start || cut > right.end)
    throw Error("Leave at least one ayah in each adjacent heading or merge the headings first.");
  left.end = cut - 1;
  right.start = cut;
}

// Transfer complete subsections as a passage boundary crosses them. A subsection
// straddling the cut stays on its original side. The adjacent edge absorbs the rest.
function resizePassages(left: Group, right: Group, cut: number) {
  boundary(left.head, right.head, cut);
  const all = [...left.children, ...right.children];
  const pivot = left.children.filter(h => h.start < cut).length +
    right.children.filter(h => h.end < cut).length;
  left.children = all.slice(0, pivot);
  right.children = all.slice(pivot);
  for (const g of [left, right]) {
    if (!g.children.length) continue;
    g.children[0].start = g.head.start;
    g.children.at(-1)!.end = g.head.end;
  }
}

export function editPassages(rows: Heading[], id: string, edit: Edit) {
  const copy = rows.map(h => ({ ...h }));
  const groups = passageGroups(copy);
  const at = groups.findIndex(g => contains(g, id));
  const group = groups[at];
  const { head, children } = group;
  const child = children.findIndex(h => h.id === id);
  const selected = children[child] || head;
  let focus = id;
  const nextId = draftIds(rows);
  const make = (h: Heading, level: 2 | 3, keepTitle = false): Heading => ({
    id: nextId(), level, start: h.start, end: h.end,
    title: keepTitle ? h.title : "", title_en: keepTitle ? h.title_en : "",
  });
  const subdivide = (g: Group) => {
    if (!g.children.length) g.children.push(make(g.head, 3, true));
    return g.children;
  };

  if (edit.kind === "resize") {
    const start = edit.edge === "start";
    const cut = edit.ayah + (start ? 0 : 1);
    if (selected[edit.edge] === edit.ayah) return { headings: rows, focus };
    const sibling = child + (start ? 0 : 1);
    if (child >= 0 && sibling > 0 && sibling < children.length) {
      boundary(children[sibling - 1], children[sibling], cut);
    } else {
      const index = start ? at : at + 1;
      const left = groups[index - 1], right = groups[index];
      if (!left || !right) throw Error("The start and end of the surah are fixed.");
      if (child >= 0) {
        // The outer H3 edge is also an H2 edge. Adjust just the two touching
        // ranges, then let renumber derive both parent boundaries.
        boundary(left.children.at(-1) ?? left.head, right.children[0] ?? right.head, cut);
      } else {
        // A transferred H3 must not absorb the whole previously unsplit passage.
        if (right.children.some(h => h.end < cut)) subdivide(left);
        if (left.children.some(h => h.start >= cut)) subdivide(right);
        resizePassages(left, right, cut);
      }
    }
  } else if (edit.kind === "move") {
    const index = groups.findIndex(g => contains(g, edit.target));
    const target = groups[index];
    if (!target || edit.target === id || (target === group && children.length === 1 && edit.target === head.id)) return { headings: rows, focus };
    if (child < 0) {
      if (target === group) return { headings: rows, focus };
      groups.splice(at, 1);
      groups.splice(groups.indexOf(target) + Number(edit.after), 0, group);
    } else {
      if (target !== group && children.length === 1)
        throw Error("Moving the only subsection would empty this passage. Split it or merge the passages first.");
      children.splice(child, 1);
      const dest = subdivide(target);
      const position = target.head.id === edit.target
        ? (edit.after ? dest.length : 0)
        : dest.findIndex(h => h.id === edit.target) + Number(edit.after);
      dest.splice(position, 0, selected);
    }
  } else if (edit.kind === "subdivide") {
    if (children.length) throw Error("Choose a subsection to split.");
    const added = make(head, 3);
    children.push(added);
    focus = added.id;
  } else if (edit.kind === "split") {
    const cut = edit.ayah;
    const base = edit.level === 2 ? head : selected;
    if (!Number.isInteger(cut) || cut <= base.start || cut > base.end)
      throw Error("Choose the first ayah of the new heading inside the selected range.");
    const added = make(base, edit.level);
    focus = added.id;
    if (edit.level === 2) {
      const right = { head: added, children: [] };
      resizePassages(group, right, cut);
      groups.splice(at + 1, 0, right);
    } else {
      const parts = subdivide(group);
      const i = parts.findIndex(h => h.start < cut && h.end >= cut);
      if (i < 0) throw Error("A subsection already starts at this ayah.");
      added.end = parts[i].end;
      boundary(parts[i], added, cut);
      parts.splice(i + 1, 0, added);
    }
  } else if (edit.kind === "level") {
    if (children.length === 1 && (child >= 0 || groups.length === 1)) {
      // A sole subsection and its parent span the same ayat. Preserve both
      // titles when promoting it, or when there is no adjacent parent.
      head.level = 3;
      children[0].level = 2;
      groups[at] = { head: children[0], children: [head] };
    } else if (child >= 0) {
      selected.level = 2;
      const segments: Group[] = [{ head: selected, children: [] }];
      if (child) segments.unshift({ head, children: children.slice(0, child) });
      if (child < children.length - 1)
        segments.push({ head: child ? make(head, 2) : head, children: children.slice(child + 1) });
      groups.splice(at, 1, ...segments);
    } else {
      if (groups.length === 1) throw Error("A surah needs at least one passage.");
      const dest = subdivide(groups[at ? at - 1 : 1]);
      head.level = 3;
      dest.splice(at ? dest.length : 0, 0, head);
      groups.splice(at, 1);
    }
  } else {
    // Merge keeps the selected title. Remove keeps the adjacent title instead.
    const merge = edit.kind === "merge";
    if (child >= 0) {
      if (children.length === 1 && !merge) {
        children.pop();
        focus = head.id;
      } else {
        const other = children[child + 1] || children[child - 1];
        if (!other) throw Error("There is no adjacent subsection.");
        const keep = merge ? selected : other;
        keep.start = Math.min(selected.start, other.start);
        keep.end = Math.max(selected.end, other.end);
        children.splice(children.indexOf(merge ? other : selected), 1);
        focus = keep.id;
      }
    } else {
      const other = groups[at + 1] || groups[at - 1];
      if (!other) throw Error("A surah needs at least one passage.");
      const keep = merge ? head : other.head;
      const discard = merge ? other : group;
      const index = Math.min(at, groups.indexOf(other));
      const pair = groups.slice(index, index + 2);
      let parts: Heading[] = [];
      if (pair.some(g => g.children.length)) {
        if (discard.children.length) {
          parts = pair.flatMap(subdivide);
        } else if (merge) {
          // The adjacent leaf survives as an H3, with its own attached data.
          discard.head.level = 3;
          parts = pair.flatMap(g => g === discard ? [g.head] : g.children);
        } else {
          // Removing the leaf extends the nearest remaining subsection.
          parts = other.children;
          parts[0].start = pair[0].head.start;
          parts.at(-1)!.end = pair[1].head.end;
        }
      }
      keep.start = pair[0].head.start;
      keep.end = pair[1].head.end;
      groups.splice(index, 2, { head: keep, children: parts });
      focus = keep.id;
    }
  }
  return { headings: renumber(groups, rows[0].start), focus };
}

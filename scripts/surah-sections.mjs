export const headings = {
  introduction: "نبذة عن السورة",
  asmaoha: "أسماء السورة وسبب التسمية",
  definition: "التعريف بالسورة",
  purposes: "مقاصد السورة",
  topics: "موضوعات السورة",
  contents: "مضمون السورة",
  grace: "فضائل السورة",
  prophet: "هدي النبي ﷺ في السورة",
  revelation: "أسباب النزول",
  ayahs_count: "عدّ الآي",
};
export const warning = "ورود الروايات هنا لا يعني الحكم بصحتها.";
export const notice = "لا تسرد صفحة أسباب النزول";
export function original(sections) {
  return sections
    .flatMap((s) => [
      "### " + s.title,
      ...s.body,
      ...(s.caution ? [warning] : []),
    ])
    .join("\n\n");
}

// Limit additions to source text with verified positional references.
function linkedTopic(r, line, i) {
  const range = r.ranges.find((x) => x.line === i);
  if (!range) return line;
  if (!range.valid)
    return line.replace(/\([٠-٩0-9\s–—-]+\)/, "").replace(/\s+\.$/, ".");
  const { from, to } = range;
  const ref = from === to ? from : from + "-" + to;
  return line.replace(
    /\(([٠-٩0-9\s–—-]+)\)/,
    "([$1](/quran:" + r.n + ":" + ref + "))",
  );
}
export function prepare(r) {
  const { qp, n, total } = r;
  const metadata = {
    ayahs: total,
    words: Number(qp.words_count),
    order: Number(qp.descent),
    type: qp.surah_type[0],
  };
  const out = [];
  for (const [key, title] of Object.entries(headings)) {
    if (key === "ayahs_count" && r.issues.some((x) => x.startsWith("Kufi ")))
      continue;
    const paragraphs = [];
    const blocks = r.sections.filter((s) => s.key === key);
    const shared = r.matches.filter(
      (x) =>
        x.exact && x.key === key && blocks.some((s) => s.title === x.heading),
    );
    const lines = (qp[key] ?? []).flatMap((line, i) => {
      if (shared.some((x) => x.j === i)) return [];
      const text = line.replace(/^\* /, "• ");
      return [key === "topics" ? linkedTopic(r, text, i) : text];
    });
    paragraphs.push(...lines);
    for (const block of blocks)
      paragraphs.push(...block.body.filter((t) => !t.startsWith(notice)));
    if (!paragraphs.length) continue;
    out.push("### " + title);
    if (key === "revelation") out.push(warning);
    if (
      key === "definition" &&
      r.issues.some((x) => x.startsWith("Classification "))
    )
      out.push("يختلف التصنيف الوارد هنا عن التصنيف في ملخص السورة.");
    out.push(...paragraphs);
  }
  return { n, id: r.id, metadata, intro: out.join("\n\n") };
}

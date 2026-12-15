import { quranRange, xml, type EpubEntryContext } from "./epub-passages.js";
import type { EpubEntry, EpubPassage } from "./epub-sources.js";

type Chunk = {file: string; ids: string[]; passages: string[]};
type Section = {title: string; href: string; range?: string; children: Map<number, Section>};

function link(sections: Map<number, Section>, number: number, title: string, href: string, range?: string) {
  // Multiple reports or explanations can share a heading. Target the first
  // one in reading order, even when later entries are in another XHTML file.
  if (!sections.has(number)) sections.set(number, {title, href, range, children:new Map()});
  return sections.get(number)!.children;
}

function list(sections: Map<number, Section>, level: number): string {
  if (!sections.size) return "";
  return "<ol>" + Array.from(sections.values(), item => {
    const range = item.range ? ` data-range="${xml(item.range)}"` : "";
    return `<li><a href="${xml(item.href)}" data-level="${level}"${range}>${xml(item.title)}</a>${list(item.children, level + 1)}</li>`;
  }).join("") + "</ol>";
}

// The spine is split into bounded files, but readers should see a single
// heading per chapter, with sections and subsections in publication order.
export class EpubChapter {
  readonly chunks: Chunk[] = [];
  private readonly sections = new Map<number, Section>();

  constructor(readonly group: string, readonly label: string, private readonly surah?: number) {}

  addEntry(file: string, anchor: string, row: EpubEntry, headings: ReadonlyMap<string, string>, context: EpubEntryContext) {
    const {sources, parent, passage, translation} = context;
    const href = file + "#" + anchor;
    if (this.surah) {
      const surah = this.surah;
      const add = (sections: Map<number, Section>, heading: EpubPassage["children"][number], target: string) =>
        link(sections, heading.number, heading.title, target, quranRange(surah, heading.first, heading.last).ref);
      if (translation) {
        if (!passage) return;
        const children = add(this.sections, passage, href);
        for (const {heading, verses} of translation)
          if (heading) add(children, heading, file + "#" + verses[0].id);
      } else {
        // A tafsir entry may span several headings or start partway through
        // one. Only link to ranges actually covered in this edition.
        for (let n = Number(row.ayahFrom); n <= row.ayahTo && n <= 286; n++) {
          const section = sources?.passages?.get(surah + ":" + n);
          if (!section) continue;
          const children = add(this.sections, section, href);
          for (const child of section.children)
            if (n >= child.first && n <= child.last) add(children, child, href);
        }
      }
      return;
    }
    const source = row.kind === "heading" ? sources?.sourceHeadings?.get(Number(row.parentId)) : parent || row;
    if (source?.h2 == null) return;
    const key = this.group + "/" + Number(source.h2);
    const title = headings.get(key);
    if (!title) return;
    const children = link(this.sections, Number(source.h2), title, href);
    if (source.h3 == null) return;
    const subtitle = headings.get(key + "/" + Number(source.h3));
    if (subtitle) link(children, Number(source.h3), subtitle, href);
  }

  navigation() {
    const number = this.surah ? ` data-number="${this.surah}"` : "";
    const attributes = (chunk: Chunk) => {
      const starts = chunk.passages.length ? ` data-passages="${chunk.passages.join(" ")}"` : "";
      return `data-chapter="${xml(this.group)}" data-items="${chunk.ids.join(" ")}"${starts}`;
    };
    const [first, ...rest] = this.chunks;
    // Keep the online reader's page offsets in machine-readable data elements.
    // The navigation document exposes only one link per chapter.
    const files = rest.map(chunk => `<data hidden="hidden" value="continuation" data-file="${chunk.file}" ${attributes(chunk)}></data>`).join("");
    return `<li><a href="${first.file}" data-level="1"${number} ${attributes(first)}>${xml(this.label)}${files}</a>${list(this.sections, 2)}</li>`;
  }
}

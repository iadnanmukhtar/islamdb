import { openSync, type Font } from "fontkit";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import sharp from "sharp";
import { root } from "../../../scripts/config.js";

const assets = join(root, "client/public/static");
// Draw outlines directly. Sharp's system text renderer can silently ignore WOFF2.
const faces = new Map<string, Font>();
function face(path: string) {
  const cached = faces.get(path);
  if (cached) return cached;
  const font = openSync(path);
  if (!("layout" in font)) throw new Error("Expected a single cover font");
  faces.set(path, font);
  return font;
}

function shapeWord(word: string, kitab: Font, size: number) {
  // Keep the whole word joined when Kitab lacks a letter (e.g. Persian peh).
  const font = [...word].every(c => kitab.hasGlyphForCodePoint(c.codePointAt(0)!)) ? kitab :
    face(fileURLToPath(import.meta.resolve("@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-400-normal.woff2")));
  const run = font.layout(word);
  const scale = size / font.unitsPerEm;
  let x = 0;
  const paths = run.glyphs.map((glyph, i) => {
    const pos = run.positions[i];
    const offset = x + pos.xOffset;
    x += pos.xAdvance;
    return `<path transform="translate(${offset} ${pos.yOffset})" d="${glyph.path.toSVG()}"/>`;
  }).join("");
  return {
    width: run.bbox.width * scale, ascent: run.bbox.maxY * scale, descent: -run.bbox.minY * scale,
    svg: `<g transform="scale(${scale} ${-scale}) translate(${-run.bbox.minX} 0)">${paths}</g>`,
  };
}

export async function lettering(value: string, role: "title" | "author", gold: string) {
  const title = role === "title";
  const kitab = face(join(assets, title ? "fonts/kitab-medium.woff2" : "fonts/kitab-base.woff2"));
  const size = title ? 74 : 46;
  const space = size * 0.24;
  const lines: ReturnType<typeof shapeWord>[][] = [[]];
  let used = 0;
  for (const token of value.trim().split(/\s+/)) {
    const word = shapeWord(token, kitab, size);
    if (used && used + word.width > 350) {
      lines.push([]);
      used = 0;
    }
    lines.at(-1)!.push(word);
    used += word.width + space;
  }
  const widths = lines.map(line => line.reduce((sum, w) => sum + w.width + space, -space));
  const width = Math.ceil(Math.max(...widths)) + 4;
  let y = 2;
  const body = lines.map((line, i) => {
    let right = (width + widths[i]) / 2;
    const baseline = y + Math.max(...line.map(w => w.ascent));
    y = baseline + Math.max(...line.map(w => w.descent)) + space;
    return line.map(word => {
      right -= word.width;
      const svg = `<g transform="translate(${right} ${baseline})">${word.svg}</g>`;
      right -= space;
      return svg;
    }).join("");
  }).join("");
  const height = Math.ceil(y - space) + 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" fill="${gold}">${body}</svg>`;
  return sharp(Buffer.from(svg)).resize(350, title ? 145 : 125, { fit: "inside", withoutEnlargement: true })
    .png().toBuffer({ resolveWithObject: true });
}

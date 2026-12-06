import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ZipFile } from "yazl";
import { root } from "../../../scripts/config.js";

// Use the reader's exact faces, weight mappings and Arabic phrase subset offline.
export async function addEpubFonts(zip: ZipFile) {
  const assets = join(root, "client/public/static");
  const styles = await Promise.all(["kitab", "hafs"].map(family =>
    readFile(join(assets, "css", family + ".css"), "utf8")));
  const fonts = new Set<string>();
  const faces = styles.flatMap(style => style.match(/@font-face\s*\{[^}]+\}/g) || []);
  const css = faces.join("\n").replace(/url\("\.\.\/fonts\/([\w.-]+)(?:\?[^"]*)?"\)/g, (_, filename: string) => {
    fonts.add(filename);
    return 'url("fonts/' + filename + '")';
  }) + '\nbody { font-family: serif; }\n[lang="ar"] { font-family: Kitab, serif; }\n.quran-ayah { font-family: Hafs, Kitab, serif; }\n';
  zip.addBuffer(Buffer.from(css), "book/typography.css");
  const manifest = ['<item id="typography" href="typography.css" media-type="text/css"/>'];
  for (const filename of fonts) {
    zip.addFile(join(assets, "fonts", filename), "book/fonts/" + filename, {compressionLevel:1});
    const type = filename.endsWith(".otf") ? "font/otf" : "font/woff2";
    manifest.push(`<item id="font-${manifest.length}" href="fonts/${filename}" media-type="${type}"/>`);
  }
  for (const family of ["kitab", "hafs"])
    zip.addFile(join(assets, "fonts", family + "-OFL.txt"), "META-INF/" + family + "-OFL.txt");
  return manifest.join("\n");
}

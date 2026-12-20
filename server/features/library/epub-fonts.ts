import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ZipFile } from "yazl";
import { root } from "../../../scripts/config.js";

// Keep the book reflowable in external reading systems. Reading direction comes
// from XHTML attributes so the same styles work with either page progression.
const typography = `
body { font-family: Georgia, serif; line-height: 1.6; }
article { margin: 0 auto 1.8em; }
article + article { border-top: 1px solid #d5c6a6; padding-top: 1em; }
h1, article > h2, .epub-opening, .epub-title, .epub-grade { text-align: center; }
h1, h2, h3, .epub-title, .epub-source { page-break-after: avoid; }
article > h2, .epub-grade { font-size: .9em; font-weight: normal; }
article > h2 a, .epub-verse, .epub-subpassage > h4 a { color: #8e6224; text-decoration: none; }
p { margin: .5em 0; widows: 2; orphans: 2; }
[lang="ar"], [lang="ur"] { font-family: Kitab, serif; }
.markdown-inline-arabic { font-size: 1.3em; }
[lang="ar"] .markdown-inline-arabic { font-size: inherit; }
div[lang="ar"], div[lang="ur"] { font-size: 1.25em; line-height: 1.8; }
.epub-title, .epub-opening h3 { font-size: 1.25em; font-weight: bold; }
.epub-chain, .epub-part, .epub-grade { color: #655f53; font-size: .9em; }
.epub-hadith .epub-body, .epub-sharh .epub-source { color: #19573e; font-size: 1.1em; }
.epub-hadith .epub-body em, .epub-sharh .epub-source em { font-style: normal; }
.epub-sharh .epub-source, .epub-tafsir .epub-source { text-align: center; padding-bottom: .7em; border-bottom: 1px solid #d5c6a6; }
.epub-passage-title { text-align: center; font-size: 1.12em; font-weight: normal; }
.epub-subpassage > h4 { margin: 1.25em 0 .6em; text-align: center; font-size: 1.05em; font-weight: normal; page-break-inside: avoid; page-break-after: avoid; }
.epub-subpassage > h4 a { display: block; font-size: .8em; font-weight: bold; }
.epub-trans .epub-source { text-align: justify; margin-bottom: .8em; }
.epub-verse { font-size: .8em; font-weight: bold; }
.quran-ayah { font-family: Hafs, Kitab, serif; font-weight: normal; font-style: normal; }
.epub-source .quran-ayah { font-size: 1.25em; }
.epub-invocation { display: block; margin-bottom: .5em; }
.epub-tafsir .epub-commentary .quran-ayah { color: #19573e; }
.epub-sirah .epub-body > p + p { margin-top: 0; text-indent: 1.5em; }
.epub-sirah blockquote { margin: 1em 1.5em; }
.epub-body table, .epub-commentary table { border-collapse: collapse; max-width: 100%; }
td, th { border: 1px solid #d5c6a6; padding: .32em .65em; }
${[1.55, 1.36, 1.22, 1.12, 1.06, 1].map((scale, i) =>
  `.epub-body h${i+1}, .epub-commentary h${i+1} { font-size: ${scale}em; font-weight: 900; line-height: 1.35; margin: .65em 0 .34em; }`
).join("\n")}
aside { border-top: 1px solid #d5c6a6; margin-top: 1em; padding-top: .5em; font-size: .84em; }
.epub-hadith aside { font-size: .924em; } /* 84% of the 1.1em hadith text. */
aside + aside { border-top: none; margin-top: 0; }
aside > sup + p { display: inline; }
@media (prefers-color-scheme: dark) {
  article > h2 a, .epub-verse, .epub-subpassage > h4 a, .epub-chain, .epub-part, .epub-grade { color: #d5c6a6; }
  .epub-hadith .epub-body, .epub-sharh .epub-source, .epub-tafsir .epub-commentary .quran-ayah { color: #a5dabb; }
}
span[style^="color:"] a, .epub-tafsir .epub-commentary span[style^="color:"] .quran-ayah { color: inherit; }
`;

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
  }) + typography;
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

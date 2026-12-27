import { lettering } from "./coverLettering.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { root } from "../../../scripts/config.js";
import { volumeIcons } from "../../../shared/volume-icons.js";
import { restrictedTranslation } from "../../../shared/quran-translation.js";
import { HttpError } from "../../db.js";
import { arrangeShelves, shelfBooks } from "./libraryHome.js";

const assets = join(root, "client/public/static");
const gold = "#efd291";
// Same eight bindings as .library-volume in ux-foundations.css.
const bindings = ["#283b2b", "#703c33", "#495037", "#654229", "#403044", "#72522c", "#254748", "#59352c"];

export async function renderCover(book: { type: string; name: string; authorShortName?: string | null }, position: number) {
  const icon = volumeIcons[book.type] || "book";
  const svg = await readFile(icon === "tafsir" ? join(assets, "img/tafsir.svg")
    : join(root, "client/src/shared/icons", icon + ".svg"), "utf8");
  const author = book.authorShortName?.trim();
  const layers = await Promise.all([
    sharp(Buffer.from(svg.replaceAll("currentColor", gold))).resize(50).png().toBuffer({ resolveWithObject: true }),
    ...(book.name ? [lettering(book.name, "title", gold)] : []),
    ...(author ? [lettering(author, "author", gold)] : []),
  ]);
  const gap = (428 - layers.reduce((sum, layer) => sum + layer.info.height, 0)) / (layers.length + 1);
  let y = 42;
  const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <path fill="#000" opacity=".22" d="M0 0h18v512H0zM23 0h5v512h-5z"/>
    <path fill="#fff" opacity=".16" d="M18 0h4v512h-4z"/>
    <path fill="none" stroke="#ddbc79" stroke-opacity=".62" stroke-width="2"
      d="M53 36h418v440H53zM53 42h418M53 470h418"/>
  </svg>`);
  const grain = await sharp(join(assets, "img/bookbinding-grain.webp")).resize(512, 512).png().toBuffer();
  return sharp({ create: { width: 512, height: 512, channels: 3, background: bindings[position % bindings.length] } })
    .composite([{ input: grain, blend: "soft-light" }, { input: frame }, ...layers.map(({ data, info }) => {
      const top = Math.round(y + gap);
      y += gap + info.height;
      return { input: data, top, left: Math.round(262 - info.width / 2) };
    })]).png().toBuffer();
}

export async function bookCover(alias: string) {
  const books = (await shelfBooks(alias)).filter(b => !restrictedTranslation(b.alias));
  const book = books.find(b => b.alias === alias);
  if (!book) throw new HttpError(404, "Book not found");
  const { shelves } = arrangeShelves(books, ["tafsir", "trans"].includes(book.type));
  const index = shelves.map(s => s.books.findIndex(b => b.alias === alias)).find(i => i >= 0);
  const { type, name, authorShortName } = book;
  return renderCover({ type, name, authorShortName }, index ?? 0);
}

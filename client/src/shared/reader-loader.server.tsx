import hadith from "../../public/static/img/logo2.svg?raw";
import quran from "../../public/static/img/quran-logo2.svg?raw";
import { isQuranPath } from "./site-brand";

const icon = (svg: string) => "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
const marks = { hadith: icon(hadith), quran: icon(quran) };

export function ReaderLoader(props: { path: string }) {
  const brand = isQuranPath(props.path) ? "quran" : "hadith";
  return (
    <div id="reader-loader" data-brand={brand} role="status" aria-label="Loading page">
      <img src={marks[brand]} alt="" width="56" height="56" />
      <svg width="96" height="96" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
        <circle cx="48" cy="48" r="46" opacity=".1" />
        <circle cx="48" cy="48" r="46" stroke-dasharray="86 300" stroke-linecap="round" />
      </svg>
    </div>
  );
}

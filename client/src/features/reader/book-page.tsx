import { splitProps, type JSX } from "solid-js";

const passage = "passage-layout row g-0";
const layouts = {
  contents: passage + " book-contents-layout ux-system ux-book-toc",
  reader: passage + " book-reader-layout",
  detail: passage,
  mushaf: "book-reader-layout quran-mushaf-layout",
  quranContents: "quran-library ux-system row g-0 ux-book-toc container-fluid",
  libraryHome: "home-library ux-system",
};

export function BookPage(props: JSX.HTMLAttributes<HTMLElement> & { layout: keyof typeof layouts; readingControls?: boolean }) {
  const [p, main] = splitProps(props, ["layout", "readingControls", "class", "children"]);
  const controls = () => p.readingControls ?? ["reader", "contents", "mushaf"].includes(p.layout);
  return <main class={layouts[p.layout] + (p.class ? " " + p.class : "")}
    data-reading-controls={controls() ? "" : undefined} {...main}>{p.children}</main>;
}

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

export function BookPage(props: JSX.HTMLAttributes<HTMLElement> & { layout: keyof typeof layouts }) {
  const [p, main] = splitProps(props, ["layout", "class", "children"]);
  return <main class={layouts[p.layout] + (p.class ? " " + p.class : "")} {...main}>{p.children}</main>;
}

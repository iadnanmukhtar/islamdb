export async function printReading(element: HTMLElement, title: string, printStyles?: string, current = () => true) {
  const host = document.createElement("div"),
    output = document.createElement("main"),
    heading = document.createElement("h1");
  output.className = "book-printout";
  heading.textContent = title;
  heading.dir = "auto";
  output.append(heading, element.cloneNode(true));
  if (printStyles) {
    const style = document.createElement("style");
    style.media = "print";
    style.textContent = printStyles;
    host.append(style);
  }
  host.append(output);
  document.body.append(host);
  const originalTitle = document.title;
  try {
    if (printStyles) {
      const images = Array.from(output.querySelectorAll("img"));
      await Promise.all(images.map(async image => {
        image.loading = "eager";
        try { await image.decode(); }
        catch { throw Error("Couldn’t load an image for printing" + (image.alt ? " (“" + image.alt + "”)" : "") + ". Please try again."); }
      }));
      const sample = output.textContent || "";
      await Promise.all(["16px Kitab", "bold 16px Kitab", "16px Hafs"].map(font => document.fonts.load(font, sample)));
    }
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => done()));
    if (current()) {
      if (printStyles) document.title = title;
      await window.print();
    }
  } finally {
    if (printStyles && document.title === title) document.title = originalTitle;
    host.remove();
  }
}

export async function printReading(element: HTMLElement, title: string) {
  const host = document.createElement("div"),
    output = document.createElement("main"),
    heading = document.createElement("h1");
  output.className = "book-printout";
  heading.textContent = title;
  output.append(heading, element.cloneNode(true));
  host.append(output);
  document.body.append(host);
  try {
    await document.fonts.ready;
    await new Promise<void>((done) => requestAnimationFrame(() => done()));
    window.print();
  } finally {
    host.remove();
  }
}

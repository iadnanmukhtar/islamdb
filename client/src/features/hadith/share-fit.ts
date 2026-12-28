export function overflows(contents: HTMLElement) {
  return contents.scrollHeight > contents.clientHeight + 1 ||
    contents.scrollWidth > contents.clientWidth + 1;
}

// Find the largest fitting percentage without walking every intermediate size.
export function fitShareCard(card: HTMLElement, contents: HTMLElement) {
  const scale = "--share-scale", zoom = "--share-content-zoom";
  function search(property: string, low: number, high: number) {
    const apply = (percent: number) => card.style.setProperty(property, String(percent / 100));
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      apply(mid);
      if (overflows(contents)) high = mid - 1;
      else low = mid;
    }
    apply(low);
  }
  card.style.removeProperty(zoom);
  card.style.setProperty(scale, "1");
  if (!overflows(contents)) return;
  search(scale, 48, 99);
  // Long passages also need to scale the artwork, references and footer.
  if (overflows(contents)) search(zoom, 1, 99);
}

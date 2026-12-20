export function headingAtLine(rows: NodeListOf<HTMLElement>, line: number) {
  let current = rows[0];
  for (const row of rows) {
    if (row.getBoundingClientRect().top > line) break;
    current = row;
  }
  return current;
}

// Read positions once per animation frame so the rail follows both wheel scrolling and anchor jumps.
export function trackVisibleHeading(
  headings: () => NodeListOf<HTMLElement> | undefined,
  select: (heading: HTMLElement) => void,
  readingLine: (first: HTMLElement) => number,
  content?: HTMLElement,
) {
  let frame = 0;
  function update() {
    frame = 0;
    const rows = headings();
    if (!rows?.length) return;
    select(headingAtLine(rows, readingLine(rows[0])));
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }
  const observer = content && new ResizeObserver(schedule);
  if (content) observer?.observe(content);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("hashchange", schedule);
  window.addEventListener("resize", schedule);
  schedule();
  return () => {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("hashchange", schedule);
    window.removeEventListener("resize", schedule);
  };
}

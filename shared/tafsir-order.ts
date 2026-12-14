// Ranges within each surah are in increasing ayah order. Numeric object keys
// enumerate in ascending order regardless of the order returned by MySQL.
export type TafsirRanges = Record<number, [number, number][]>;

export function isReverseSurahOrder(book: Record<string, unknown>) {
  return Number(book.surah_dir) === 1;
}

export function isLocalReverseTafsir(book: Record<string, unknown>) {
  return book.source === "local" && isReverseSurahOrder(book);
}

export function coveredSurahs(ranges: TafsirRanges, reverse: boolean) {
  const numbers = Object.keys(ranges).map(Number).filter(n => ranges[n].length);
  return reverse ? numbers.reverse() : numbers;
}

export function adjacentSurahs(surah: number, reverse: boolean, ranges?: TafsirRanges) {
  const numbers = ranges && coveredSurahs(ranges, reverse);
  const step = reverse ? -1 : 1;
  return {
    previous: numbers ? numbers.findLast(n => (n - surah) * step < 0) : surah - step,
    next: numbers ? numbers.find(n => (n - surah) * step > 0) : surah + step,
  };
}

export function firstCoveredRange(ranges: TafsirRanges, surah: number, from = 1, to = Infinity) {
  return ranges[surah]?.find(([start, end]) => end >= from && start <= to);
}

// A division can begin or end inside a surah, or even inside a single commentary.
export function divisionPassages(ranges: TafsirRanges, reverse: boolean, start: string, end: string) {
  const [first, from] = start.split(":").map(Number);
  const [last, to] = end.split(":").map(Number);
  return coveredSurahs(ranges, reverse).flatMap(surah => {
    if (surah < first || surah > last) return [];
    const range = firstCoveredRange(ranges, surah, surah === first ? from : 1, surah === last ? to : Infinity);
    return range ? [{ surah, ayah: range[0], endAyah: range[1] }] : [];
  });
}

// If two divisions begin in the same covered surah, keep their ayahs ascending.
export function coveredDivisions<T extends { start: string; end: string }>(
  divisions: T[], ranges: TafsirRanges, reverse: boolean,
) {
  return divisions.flatMap(division => {
    const passages = divisionPassages(ranges, reverse, division.start, division.end);
    return passages.length ? [{ division, passages }] : [];
  }).sort((a, b) => {
    const first = a.passages[0], second = b.passages[0];
    return (reverse ? -1 : 1) * (first.surah - second.surah) || first.ayah - second.ayah;
  });
}

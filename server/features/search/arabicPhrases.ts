// Input is already normalized. Change one word at a time and require the
// surrounding phrase so guesses about stems cannot match scattered words.
export function arabicPhrases(query: string) {
  const words = query.trim().split(/\s+/);
  if (words.length < 3 || words.length > 10 ||
      !words.every(word => /^[ء-غف-ي]+$/u.test(word))) return [];

  const phrases = new Set<string>();
  const add = (i: number, word: string) => {
    if (phrases.size < 8 && word !== words[i])
      phrases.add(words.with(i, word).join(" "));
  };
  const pronouns = ["كما", "كم", "كن", "ك", "هما", "هم", "هن", "ها", "ه"];
  const endings = words.map(word => word.startsWith("ال") ? undefined :
    pronouns.find(s => word.endsWith(s) && word.length >= s.length + 3));
  words.forEach((word, i) => {
    const suffix = endings[i];
    if (suffix && suffix.length > 1) add(i, word.slice(0, -suffix.length) + suffix[0]);
    if (/^[وفب]ال.{3,}$/u.test(word)) add(i, word.slice(1));
    else if (/^لل.{3,}$/u.test(word)) add(i, "ا" + word.slice(1));
    else if (/^[وف].{3,}$/u.test(word)) add(i, word.slice(1));
    if (word.startsWith("ال") && word.length >= 5) add(i, word.slice(2));
    else if (i === 0 && word.length >= 3 && !word.startsWith("ال")) add(i, "ال" + word);
  });
  // Prioritize the first word for added particles, after trying removals.
  const first = words[0];
  if (first.length >= 3) {
    if (!/^[وف]/u.test(first)) {
      add(0, "و" + first);
      add(0, "ف" + first);
    }
    if (first.startsWith("ال") && first.length >= 5) {
      add(0, "ب" + first);
      add(0, "ل" + first.slice(1));
    }
  }
  for (const replacement of pronouns) {
    endings.forEach((suffix, i) => {
      if (suffix && replacement.length > 1 && suffix[0] === replacement[0])
        add(i, words[i].slice(0, -suffix.length) + replacement);
    });
  }
  words.forEach((word, i) => {
    if (word.length >= 3 && !word.startsWith("ال")) add(i, "ال" + word);
  });
  return phrases.size ? [words.join(" "), ...phrases] : [];
}

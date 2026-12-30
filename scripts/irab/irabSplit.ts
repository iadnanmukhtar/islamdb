// Match quotations against the Arabic of this passage only. Keep source
// strings intact: normalization is exclusively for finding the anchors.
function words(text: string): string[] {
  return (
    text
      .replace(/ٱلَّيْل/g, "الليل")
      .replace(/وٰ/g, "ا")
      .replace(/ـٔ(?=ِي)/g, "ي")
      .replace(/ييّ/g, "يّ")
      .normalize("NFD")
      .replace(/[\p{M}ـۥۦ]/gu, "")
      .replace(/ٱ/g, "ا")
      .replace(/ى/g, "ي")
      .match(/[ء-ي]+/g) ?? []
  );
}

function match(word: string, verse: string) {
  if (word === verse) return 5;
  if (word.length < 2) return 0;
  if (word.startsWith("ال") && verse === "ل" + word.slice(1)) return 4;
  if (verse.replace(/^[وف]/, "") === word) return 4;
  const skeleton = word.replace(/ا/g, "");
  if (
    skeleton &&
    (skeleton === verse.replace(/ا/g, "") || skeleton === verse.replace(/^[وف]/, "").replace(/ا/g, ""))
  )
    return 3;
  if (word.length >= 3 && (verse.startsWith(word) || verse.endsWith(word))) return 2;
  return 0;
}

function score(quote: string[], verse: string[]) {
  let best = 0;
  for (let i = 0; i < verse.length; i++) {
    let value = 0;
    for (let j = 0; j < quote.length && i + j < verse.length; j++) {
      const points = match(quote[j], verse[i + j]);
      if (!points) {
        // Ellipses in a quoted clause can stand for intervening words.
        if (value && quote[j].length > 2 && verse.slice(i + j).some((w) => match(quote[j], w) >= 3)) value += 2;
        break;
      }
      value += points;
    }
    best = Math.max(best, value);
  }
  return best;
}

type Unit = { text: string; quote: string; sentence: boolean };

function units(body: string, daas: boolean): Unit[] {
  const anchors = daas
    ? /﴿([^﴾\n]+)﴾/g
    : /(?:^|\s)(?:و?جملة(?:[^«\n]{0,24}«|: (?=أمّه هاوية))([^»\n]+)»)|\(([^()]+)\)/g;
  const result: Unit[] = [];
  let start = 0,
    quote = "",
    sentence = false;
  for (const m of body.matchAll(anchors)) {
    const pos = m.index;
    if (!daas && m[2]) {
      const before = body.slice(Math.max(0, pos - 32), pos);
      if (sentence && !body.slice(start, pos).trimStart().includes("\n")) continue;
      if (
        /(?:^|\s)(?:ب|ل|من|مثل|بعد|على|قبل|عن|إلى|في|بفعل|لفظ|محذوف|تقديره|وهو|بالخبر|المبتدأ|خبر|للمبتدأ|الموصول|بالفعل|فاعل)\s*$/.test(
          before.trimEnd(),
        )
      )
        continue;
      if (/^[\d٠-٩\sـ-]+$/.test(m[2])) continue;
    }
    if (quote) {
      result.push({ text: body.slice(start, pos), quote, sentence });
      start = pos;
    }
    quote = m[1] ?? m[2];
    sentence = !daas && !!m[1];
  }
  result.push({ text: body.slice(start), quote, sentence });
  return result;
}

// Morphology can list several headwords. Rhetoric and benefits are
// arguments: keep continuations and examples with their numbered point.
function topics(body: string, morphology: boolean) {
  return body
    .split(morphology ? /(?=^\([^()\n]+\)|^[ء-ي][^\s]+،)/m : /(?=^\d+\s*[-ـ])/m)
    .map((text) => ({ text, quote: "", sentence: false }));
}

function topicScores(text: string, verses: string[][], morphology: boolean) {
  const head = morphology && text.match(/^(?:\(([^)]+)\)|([^\s]+)،)/);
  if (head) {
    const scores = verses.map((v) => score(words(head[1] || head[2]), v));
    if (Math.max(...scores) >= 3) return scores;
  }
  const quotes = [...text.matchAll(/[«﴿]([^»﴾]+)[»﴾]/g)].map((m) => words(m[1]));
  const scores = verses.map((v) => Math.max(0, ...quotes.map((q) => score(q, v))));
  if (Math.max(...scores) >= 8) return scores;
  const tokens = new Set(words(text).filter((w) => w.length >= 4));
  return verses.map((v) =>
    v.reduce((sum, w) => sum + (tokens.has(w) || tokens.has(w.replace(/^[وف]/, "")) ? w.length : 0), 0),
  );
}

// Intact numbered boundaries outrank word matches. Some editions put
// the next number on the same line as the preceding sentence.
export function splitIrab(
  body: string,
  title: string,
  arabic: string[],
  daas: boolean,
  surah: number,
  first: number,
): string[] {
  if (arabic.length === 1) return [body];
  const key = surah + ":" + first;
  const cuts = [{ index: 0, offset: 0 }];
  if (!daas && (title.startsWith("الإعراب") || title === "الصرف")) {
    for (const m of body.matchAll(/(?:^|\s)(?:\((\d+)(?:\s*[-ـ]\s*\d+)?\)|(\d+)\s*[-ـ])(?=\s|\()/g)) {
      const marker = Number(m[1] || m[2]);
      // A few printed group numbers disagree with their opening words.
      // Adjust the boundary only, keeping the author's text verbatim.
      const corrected = title === "الصرف" ? undefined : markerCorrections[key]?.[marker];
      const offset = (corrected ?? marker) - first;
      const prev = cuts.at(-1)!;
      if (offset <= prev.offset || offset >= arabic.length) continue;
      // "3- 4-" is one range heading, not a verse containing "3-".
      if (!/[ء-ي]/.test(body.slice(prev.index, m.index))) continue;
      if (/الآية|الآيتين|سورة/.test(body.slice(Math.max(0, m.index - 12), m.index))) continue;
      cuts.push({ index: m.index, offset });
    }
  }
  if (daas && surah === 77 && first >= 16) {
    const index = body.search(/و(?:الآية (?:التي (?:بعدها|تليها)|التالية)|التي تليها):? سبق إعرابها/);
    if (index > 0) cuts.push({ index, offset: (first === 48 ? 49 : first + arabic.length - 1) - first });
  }
  // In these source rows a damaged opening quotation mark and initial
  // letter leave no matchable word. Record the surviving start verbatim.
  if (daas)
    for (const [ayah, anchor] of boundaries[key] ?? []) {
      const index = body.indexOf(anchor);
      if (index > cuts.at(-1)!.index && ayah - first < arabic.length) cuts.push({ index, offset: ayah - first });
    }
  const parts = cuts.flatMap(({ index, offset }, i) => {
    const end = cuts[i + 1];
    const passage = body.slice(index, end?.index);
    return align(passage, title, arabic.slice(offset, end?.offset), daas, first + offset);
  });
  // The note on the recurring refrain spans later numbered blocks.
  if (surah === 55 && !daas && title.startsWith("الإعراب")) {
    const refrain = body.match(
      /\(فبأي [^)]*\) مثل الأولى مفردات وجملا\[\^\d+\] في (?:الآيات الثماني|المواضع الثمانية) التالية/,
    )?.[0];
    if (refrain)
      for (const [i, verse] of arabic.entries()) {
        if (words(verse)[0].startsWith("فباي") && !parts[i].includes(refrain)) parts[i] += "\n\n" + refrain;
      }
  }
  return parts;
}

const markerCorrections: Record<string, Record<number, number>> = {
  "37:133": { 135: 134 }, // إذ نجيناه
  "78:21": { 25: 27 }, // لا يرجون حسابا
  "90:8": { 10: 11, 11: 13 }, // فلا اقتحم، فك رقبة
};

const boundaries: Record<string, [number, string][]> = {
  "26:160": [
    [162, "والآية/ 162/"],
    [163, "وإعراب الآية/ 163/"],
    [164, "وإعراب الآية/ 164/"],
    [165, "﴿أَتَأْتُونَ"],
  ],
  "26:178": [[181, "﴿أَوْفُوا الْكَيْلَ﴾"]],
  "26:188": [
    [190, "وانظر في إعراب الآية 190"],
    [192, "﴿وَإِنَّهُ لَتَنْزِ"],
  ],
  "69:2": [[3, "﴿وَما أَدْراكَ﴾"]],
  "70:15": [[18, "وما بعده معطوف عليه"]],
  "77:8": [
    [9, "وما بعده معطوف عليه"],
    [12, "﴿لِأَيِّ﴾"],
  ],
  "77:48": [[50, "﴿فَبِأَيِّ﴾"]],
  "78:1": [[5, "والآية التي بعدها"]],
  "78:12": [
    [13, "والتي تليها"],
    [14, "﴿وَأَنْزَلْنا﴾"],
  ],
  "78:17": [[20, "والآية التي تليها"]],
  "81:1": [[2, "والآيات التي تليها"]],
  "81:7": [[9, "﴿بِأَيِّ﴾"]],
  "81:10": [[14, "﴿عَلِمَتْ"]],
  "101:1": [
    [2, "﴿مَا الْقارِعَةُ﴾"],
    [3, "﴿وَما﴾"],
  ],
  "2:147": [[148, "َ لِكُلٍّ»"]],
  "3:116": [[117, "َثَلُ»"]],
  "4:172": [[173, "﴿فَأَمَّا الَّذِينَ آمَنُوا﴾"]],
  "10:64": [[65, "﴿وَلا﴾"]],
  "12:86": [[87, "﴿يا﴾"]],
  "16:32": [[33, "َلْ»"]],
  "18:47": [[48, "َ عُرِضُوا»"]],
  "20:91": [[94, "الَ»"]],
  "23:21": [
    [22, "َ عَلَيْها»"],
    [23, "﴿وَلَقَدْ﴾"],
  ],
  "26:15": [
    [16, "َ أْتِيا»"],
    [17, "﴿أَنْ﴾"],
  ],
  "37:168": [[173, "َ إِنَّ جُنْدَنا»"]],
  "40:79": [
    [81, "َ يُرِيكُمْ»"],
    [82, "﴿أَفَلَمْ﴾"],
  ],
  "44:44": [
    [52, "ِي جَنَّاتٍ»"],
    [53, "﴿يَلْبَسُونَ﴾"],
  ],
  "51:40": [[41, "﴿وَفِي عادٍ إِذْ أَرْسَلْنا﴾"]],
};

// Recurrent clauses can be analysed once for several verses. A
// cross-reference inside a note does not by itself extend its scope.
function sharedTargets(text: string, quote: string, verses: string[][], candidates: number[], first: number) {
  const tokens = words(quote);
  const all = verses.map((_, i) => i);
  if (/أمّا من بخل.*للعسرى/.test(quote)) return all.filter((i) => first + i >= 8 && first + i <= 10);
  if (/أفرأيتم.*المنشئون/.test(quote)) return all.filter((i) => first + i <= 72);
  if (/وجوه.*ضاحكة/.test(quote)) return all.filter((i) => first + i <= 39);
  if (/سلام.*المؤمنين/.test(quote) && first === 107) return all.filter((i) => i >= 2);
  if (/إنّ في ذلك [\s\S]*العزيز الرحيم/.test(quote))
    return all.filter((i) => /ان في ذلك|وان ربك/.test(verses[i].join(" ")));
  if (/^فبأي/.test(quote)) return all.filter((i) => verses[i][0].startsWith("فباي"));
  if (/^كلّها إنّ .*كتاب مرقوم/.test(quote)) return all.filter((i) => first + i <= 20);
  if (candidates.length > 1 && /في الآيتين/.test(text)) return candidates;
  if (quote === "الواو" && /في المواضع (?:الثلاثة|الأربعة|الخمسة)/.test(text))
    return all.filter((i) => verses[i].some((w) => w.startsWith("و") && w.length > 1) && (first === 133 || i > 0));
  if (quote === "إذا" && /بقية الظروف المعطوفة/.test(text))
    return all.filter((i) => score(["اذا"], verses[i]) >= 4);
  if (quote === "السماء" && text.includes("ومثله") && verses[1][1] === "الكواكب") return [0, 1];
  if (/^الواو$/.test(quote) && /عاطفة في الموضعين/.test(text))
    return all.filter((i) => verses[i][0].startsWith("و") && i > 0);
  if (quote === "الفاء" && /في الموضعين/.test(text)) return all.filter((i) => verses[i][0].startsWith("ف"));
  if (candidates.length > 1 && /في الموضعين|في المواضع|في الآيات|وكذلك في الموضعين/.test(text)) return candidates;
  if (tokens.length > 1 && /[،,]/.test(quote)) {
    const list = all.filter((i) => tokens.some((w) => score([w], verses[i]) >= 4));
    if (list.length > 1) return list;
  }
  return [];
}

function align(body: string, title: string, arabic: string[], daas: boolean, first: number) {
  if (arabic.length === 1) return [body];
  if (
    /^(?:\(\d+- *\d+\) )?[^\n]*?(?:مرّ|سبق) إعراب[^\n]*?(?:مفردات|نظائرها)/.test(body.trim()) &&
    !body.trim().includes("\n")
  )
    return arabic.map(() => body);
  const verses = arabic.map(words);
  const grammar = daas || title.startsWith("الإعراب");
  const pieces = grammar ? units(body, daas) : topics(body, title === "الصرف");
  const targets = pieces.map(({ text, quote }) => {
    const tokens = words(quote.replace(/^\s*\([^)]+\)\s*/, ""));
    if (/فضل سورة|هذه الآيات|إعراب الآيتين/.test(text) && !grammar) return [];
    const scores = grammar ? verses.map((v) => score(tokens, v)) : topicScores(text, verses, title === "الصرف");
    const best = Math.max(...scores);
    if (
      !best ||
      (grammar && (tokens.length === 0 || /^(الواو|الفاء|اللام|الباء|الكاف|الهاء|التاء|النون|الألف)$/.test(quote)))
    )
      return [];
    return scores.flatMap((value, i) => (value === best ? [i] : []));
  });
  const result = verses.map(() => "");
  let current = 0;
  for (let i = 0; i < pieces.length; i++) {
    const { text, quote, sentence } = pieces[i];
    const candidates = targets[i];
    let next: number | undefined;
    for (let k = i + 1; k < targets.length; k++)
      if (targets[k].length === 1) {
        next = targets[k][0];
        break;
      }
    const shared = !daas && grammar ? sharedTargets(text, quote, verses, candidates, first) : [];
    if (shared.length) {
      for (const j of shared) result[j] += text;
      current = shared[0];
      continue;
    }
    if (!grammar || pieces.length === 1) {
      for (const j of candidates.length ? candidates : verses.keys()) result[j] += text;
      continue;
    }
    if (quote === "الواو" && first === 92 && verses.at(-1)?.[0].startsWith("وتصلي")) current = verses.length - 1;
    else if (candidates.length > 2 && /الثالثة|الثالث\)/.test(quote)) current = candidates[2];
    else if (candidates.length > 1 && /الثانية|الثاني\)/.test(quote)) current = candidates[1];
    else if (candidates.length > 1 && /الأولى|الأول\)/.test(quote)) current = candidates[0];
    else if (candidates.length === 1) current = candidates[0];
    else if (
      !i &&
      quote === "الواو" &&
      next === 1 &&
      !verses[0][0].startsWith("و") &&
      verses[1][0].startsWith("و") &&
      text.includes("واو القسم")
    )
      current = 1;
    else if (!i || (sentence && !pieces[i - 1].sentence)) current = candidates[0] ?? 0;
    else if (next !== undefined && /^(الواو|الفاء)$/.test(quote)) {
      current = candidates.includes(next) || !candidates.length ? next : candidates[0];
    } else if (candidates.length && !candidates.includes(current))
      current = candidates.find((j) => j >= current) ?? candidates[0];
    // A single quotation can cross the ayah boundary. The writer
    // sometimes gives one predicate for two consecutive quotations.
    if (
      daas &&
      i + 1 < pieces.length &&
      text.trim().endsWith("﴾") &&
      targets[i + 1].length === 1 &&
      next !== undefined &&
      next !== current
    ) {
      const joint = text + pieces[++i].text;
      result[current] += joint;
      result[next] += joint;
      current = next;
      continue;
    }
    const tokens = words(quote);
    const end = verses[current + 1];
    if (end && tokens.length > 1 && !text.includes("الآية")) {
      for (let cut = 1; cut < tokens.length; cut++) {
        if (cut > verses[current].length || tokens.length - cut > end.length) continue;
        if (
          tokens.slice(0, cut).every((w, k) => match(w, verses[current].at(k - cut)!) >= 3) &&
          tokens.slice(cut).every((w, k) => match(w, end[k]) >= 3)
        ) {
          result[current + 1] += text;
          break;
        }
      }
    }
    const through = text.match(/(?:هذه الآية وما بعدها|الآيات التي تليها معطوفة عليها) إلى الآية\s*\(?(\d+)/);
    const last = through ? Math.min(verses.length - 1, Number(through[1]) - first) : current;
    for (let j = current; j <= Math.max(current, last); j++) result[j] += text;
  }
  return result;
}

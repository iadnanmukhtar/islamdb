// Evidence and unresolved imports are in docs/CONTENT_SOURCES.md. Use stable
// book IDs for catalog and reader entries. Only synthetic works need aliases.
import { quranCorpus } from "../../../../shared/dictionary-corpus";
type BookKey = number | string;
type Contribution = { book: BookKey; material: string; url?: string };
type Contributor = {
  name: string;
  url?: string;
  contributions?: Contribution[];
};

function works(material: string, ...books: BookKey[]): Contribution[] {
  return books.map(book => ({ book, material }));
}

// The same edition can have a different identifier in each source library.
function editions(material: string, base: string, paths: Record<number, string | number>): Contribution[] {
  return Object.entries(paths).map(([book, path]) => ({ book: Number(book), material, url: base + path }));
}

const hdith = "https://hdith.com/encyclopedia/book/b-";
const shamela = "https://shamela.ws/book/";
const quranEnc = "https://quranenc.com/en/browse/";
const alim = "https://www.alim.org/";
const studies = "https://islamicstudies.info/quran/";

export const contributors = {
  alim: {
    name: "Alim.org", url: alim,
    contributions: [
      ...editions("Translation and commentary", alim, { 100387: "translation/yusuf-ali" }),
      ...editions("Surah introductions", alim + "quran/tafsir/", {
        100001: "maududi/surah/1/0/", 100002: "ibn-kathir/surah/1/0/",
      }),
    ],
  },
  alukah: {
    name: "Alukah", url: "https://www.alukah.net/books/files/book_17009/bookfile/mojtabadaynight.pdf",
    contributions: works("Arabic edition", 100429),
  },
  dorar: {
    name: "Dorar al-Saniyyah", url: "https://dorar.net/",
    contributions: [
      ...editions("Arabic text", "https://dorar.net/", { 100383: "tafseer" }),
      ...editions("Hadith explanations", "https://dorar.net/", { 100402: "hadith" }),
    ],
  },
  hdith: {
    name: "HDITH", url: "https://hdith.com/",
    contributions: [
      ...editions("Arabic text", hdith, {
        14: 17, 16: 19, 17: 11, 30: 16, 31: 15, 33: 14, 34: 13, 35: 21, 36: 23, 37: 26, 100412: 81,
      }),
      ...editions("Commentary", hdith, {
        100388: 34, 100389: 43, 100390: 35, 100391: 36, 100392: 37, 100393: 40,
        100394: 89, 100395: 39, 100396: 42, 100397: 44, 100398: 38, 100399: 41,
        100400: 45, 100401: 46, 100416: 69, 100417: 85, 100418: 73,
      }),
      ...editions("Hadith metadata", hdith, {
        1: 1, 2: 2, 3: 5, 4: 3, 5: 4, 6: 6, 7: 7, 8: 8, 9: 9, 10: 24, 11: 10, 13: 22, 18: 18, 32: 33,
      }),
    ],
  },
  interIslam: {
    name: "Inter-Islam", url: "http://inter-islam.org/hadeeth/hadeethdex.htm",
    contributions: works("English text", 100404),
  },
  islamicStudies: {
    name: "IslamicStudies.info", url: studies,
    contributions: editions("Translation and commentary", studies, { 100385: "dawat.php", 100386: "ishraq.php" }),
  },
  islamweb: {
    name: "Islamweb", url: "https://www.islamweb.net/ar/library/content/200/16068/index.php",
    contributions: works("Arabic text", 100413),
  },
  mquran: {
    name: "MQuran", url: "https://mquran.org/content/category/2/1/4/",
    contributions: works("Translation and notes", 100384),
  },
  quranEnc: {
    name: "QuranEnc", url: "https://quranenc.com/",
    contributions: [
      ...editions("English translation", quranEnc, { 100351: "english_saheeh", 100352: "english_rwwad", 100353: "english_hilali_khan" }),
      ...editions("Arabic text", quranEnc, { 100354: "arabic_nafahat", 100355: "arabic_yaseer" }),
      { book: "quran-dictionary", material: "Gharib al-Quran · al-Khudayri", url: quranEnc + "arabic_seraj" },
    ],
  },
  qul: { name: "Quranic Universal Library (QUL)", url: "https://qul.tarteel.ai/" },
  turath: {
    name: "Turath", url: "https://app.turath.io/book/4425",
    contributions: works("Arabic text and print scan", 100462),
  },
  shamela: {
    name: "Shamela", url: "https://shamela.ws/",
    contributions: [
      ...editions("Arabic edition", shamela, { 12: 1733, 100435: 31307, 100436: 96495, 100437: 124910 }),
      ...editions("Editorial notes and selected Arabic readings", shamela, { 15: 9647 }),
      ...editions("Grading notes", shamela, { 8: 25794 }),
      ...works("Arabic edition", 11, 18, 50, 61, 100382, 100406, 100407, 100408, 100414, 100415,
        100419, 100420, 100421, 100422, 100423, 100430, 100431, 100432, 100433, 100438, 100439),
    ],
  },
  sunnah: {
    name: "Sunnah.com", url: "https://sunnah.com/",
    contributions: [
      ...editions("Original import", "https://sunnah.com/", { 15: "adab" }),
      ...editions("Collection", "https://sunnah.com/", { 32: "shamail" }),
      ...editions("Selected reports", "https://sunnah.com/", { 61: "riyadussalihin" }),
      ...editions("Chapter headings", "https://sunnah.com/", {
        1: "bukhari", 2: "muslim", 3: "nasai", 4: "abudawud", 5: "tirmidhi", 6: "ibnmajah", 7: "malik",
      }),
    ],
  },
  mukhtasar: {
    name: "al-Mukhtasar", url: "https://mokhtasr.com/en/books/319",
    contributions: works("Surah introductions", 100331),
  },
  digitalKhatt: {
    name: "Digital Khatt", url: "https://qul.tarteel.ai/mushaf_layouts/20",
    contributions: works("Page layout", "mushaf-uthmani", "mushaf-indo-pak", "mushaf-warsh"),
  },
  eQuran: {
    name: "e-Quran", url: "https://e-quran.com/",
    contributions: [{ book: "quran-dictionary", material: "Contextual meanings", url: "https://e-quran.com/indx-word.html" }],
  },
  quranCom: { name: "Quran.com", url: "https://quran.com/" },
  corpus: {
    ...quranCorpus,
    contributions: works("Word meanings and grammar", "quran-dictionary"),
  },
  quranpedia: {
    name: "Quranpedia", url: "https://quranpedia.net/",
    contributions: [{ book: "quran-dictionary", material: "Gharib al-Quran", url: "https://quranpedia.net/dumps" }],
  },
  surahQuran: {
    name: "SurahQuran", url: "https://surahquran.com/",
    contributions: works("Arabic definitions", "quran-dictionary"),
  },
  tanzil: { name: "Tanzil", url: "https://tanzil.net/" },
  nquran: { name: "NQuran", url: "https://www.nquran.com/" },
  quranicAudio: { name: "QuranicAudio", url: "https://quranicaudio.com/" },
  tarteel: { name: "Tarteel", url: "https://tarteel.ai/" },
  abuAmina: {
    name: "Abu Amina Elias", url: "https://www.abuaminaelias.com/dailyhadithonline/",
    contributions: works("Selected English titles", 1),
  },
  islamDB: {
    name: "Adnan Mukhtar (IslamDB)",
    contributions: [
      ...works("Original lessons", 100348),
      ...works("Notes", 100426),
      ...works("Topical index", 100434),
      ...works("Report links", 57, 100428),
    ],
  },
  abdulRahman: {
    name: "Muhammad Abdul Rahman", url: "https://arqadhi2.blogspot.com/",
    contributions: works("Transcription", 100427),
  },
  arnaut: {
    name: "Shuayb al-Arnaut and colleagues",
    contributions: works("Critical notes", 100409),
  },
} satisfies Record<string, Contributor>;

// Each contributor can appear in several sections, but each book credit appears once.
export const bookCredits = new Map<BookKey, { material: string; name: string; url?: string }[]>();
for (const { name, url, contributions } of Object.values<Contributor>(contributors)) {
  for (const credit of contributions ?? []) {
    const list = bookCredits.get(credit.book) ?? [];
    list.push({ name, material: credit.material, url: credit.url ?? url });
    bookCredits.set(credit.book, list);
  }
}

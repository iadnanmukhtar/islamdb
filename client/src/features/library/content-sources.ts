// Evidence and unresolved imports are in docs/CONTENT_SOURCES.md. Use stable
// book IDs for catalog and reader entries. Only synthetic works need aliases.
import { quranCorpus } from "../../../../shared/dictionary-corpus";
type BookKey = number | string;
type Contribution = { book: BookKey; material: string; url?: string };
type Contributor = {
  name: string;
  url?: string;
  description: string;
  contributions?: Contribution[];
};
type Section = { id: string; name: string; contributors: Contributor[] };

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

export const sourceSections: Section[] = [
  {
    id: "libraries", name: "Digital libraries", contributors: [
      {
        name: "Alim.org", url: alim,
        description: "Translation and commentary for [Tafsir Yusuf Ali](/quran/yusuf-ali), plus surah introductions for [Ibn Kathir](/quran/tafsir/ibn-kathir) and [Maududi](/quran/tafsir/maududi).",
        contributions: [
          ...editions("Translation and commentary", alim, { 100387: "translation/yusuf-ali" }),
          ...editions("Surah introductions", alim + "quran/tafsir/", {
            100001: "maududi/surah/1/0/", 100002: "ibn-kathir/surah/1/0/",
          }),
        ],
      },
      {
        name: "Alukah", url: "https://www.alukah.net/books/files/book_17009/bookfile/mojtabadaynight.pdf",
        description: "The PDF edition of [al-Mujtaba](/mujtaba), a selection of daily supplications.",
        contributions: works("Arabic edition", 100429),
      },
      {
        name: "Dorar al-Saniyyah", url: "https://dorar.net/",
        description: "Arabic text of [al-Tafsir al-Muharrar](/quran/tafsir/dorar-t) and selected [hadith explanations](/sharh/dorar-s).",
        contributions: [
          ...editions("Arabic text", "https://dorar.net/", { 100383: "tafseer" }),
          ...editions("Hadith explanations", "https://dorar.net/", { 100402: "hadith" }),
        ],
      },
      {
        name: "HDITH", url: "https://hdith.com/",
        description: "Arabic collections including [Musannaf Ibn Abi Shaybah](/ibnabishaybah) and [Musannaf Abd al-Razzaq](/abdalrazzaq), [Sirah Ibn Hisham](/ibnhisham), commentaries, narrator records, grades and parallel reports.",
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
      {
        name: "Inter-Islam", url: "http://inter-islam.org/hadeeth/hadeethdex.htm",
        description: "English text of [Khasail Nabawi](/sharh/shamail-kandhlawi), a commentary on al-Tirmidhi’s Shamail.",
        contributions: works("English text", 100404),
      },
      {
        name: "IslamicStudies.info", url: studies,
        description: "English translation and commentary for [Dawat al-Quran](/quran/tafsir/dawat) and [Ishraq al-Maani](/quran/tafsir/ishraq).",
        contributions: editions("Translation and commentary", studies, { 100385: "dawat.php", 100386: "ishraq.php" }),
      },
      {
        name: "Islamweb", url: "https://www.islamweb.net/ar/library/content/200/16068/index.php",
        description: "Arabic text of [Islamic History](/history), arranged by period and event.",
        contributions: works("Arabic text", 100413),
      },
      {
        name: "MQuran", url: "https://mquran.org/content/category/2/1/4/",
        description: "English translation and notes for [Ali Ünal’s commentary](/quran/tafsir/unal).",
        contributions: works("Translation and notes", 100384),
      },
      {
        name: "QuranEnc", url: "https://quranenc.com/",
        description: "Three [English translations](/books?translation), plus [al-Shawi](/quran/tafsir/shawi), [al-Yasir](/quran/tafsir/yasir) and [Gharib al-Quran](/quran/tafsir/khadiri).",
        contributions: [
          ...editions("English translation", quranEnc, { 100351: "english_saheeh", 100352: "english_rwwad", 100353: "english_hilali_khan" }),
          ...editions("Arabic text", quranEnc, { 100354: "arabic_nafahat", 100355: "arabic_yaseer", 100356: "arabic_seraj" }),
        ],
      },
      {
        name: "Quranic Universal Library (QUL)", url: "https://qul.tarteel.ai/",
        description: "Tarteel’s library supplied Quran translations, selected tafsirs and links between [similar ayat](/quran/1/1).",
      },
      {
        name: "Shamela", url: "https://shamela.ws/",
        description: "Arabic editions of [al-Tafsir al-Manar](/quran/tafsir/rida), [Bulugh al-Maram](/bulugh), [Hisn al-Muslim](/hisn), [Topical Musnad Ahmad](/ahmad-topical) and other collections and commentaries.",
        contributions: [
          ...editions("Arabic edition", shamela, { 12: 1733, 100435: 31307, 100436: 96495, 100437: 124910 }),
          ...editions("Grading notes", shamela, { 8: 25794 }),
          ...works("Arabic edition", 11, 18, 50, 61, 100382, 100406, 100407, 100408, 100414, 100415,
            100419, 100420, 100421, 100422, 100423, 100430, 100431, 100432, 100433, 100438, 100439),
        ],
      },
      {
        name: "Sunnah.com", url: "https://sunnah.com/",
        description: "[Shamail](/shamail), chapter headings for the six major collections and [Muwatta Malik](/malik), and selected reports in [Riyad al-Salihin](/riyad).",
        contributions: [
          ...editions("Collection", "https://sunnah.com/", { 32: "shamail" }),
          ...editions("Selected reports", "https://sunnah.com/", { 61: "riyadussalihin" }),
          ...editions("Chapter headings", "https://sunnah.com/", {
            1: "bukhari", 2: "muslim", 3: "nasai", 4: "abudawud", 5: "tirmidhi", 6: "ibnmajah", 7: "malik",
          }),
        ],
      },
    ],
  },
  {
    id: "quran-study", name: "Quran study", contributors: [
      {
        name: "al-Mukhtasar", url: "https://mokhtasr.com/en/books/319",
        description: "Surah introductions and objectives in [al-Tafsir al-Mukhtasar](/quran/tafsir/mokhtasar).",
        contributions: works("Surah introductions", 100331),
      },
      {
        name: "Digital Khatt", url: "https://qul.tarteel.ai/mushaf_layouts/20",
        description: "The [Mushaf](/quran/page/1) uses the Digital Khatt layout based on the King Fahd Complex’s 1421 AH printing.",
        contributions: works("Page layout", "mushaf-uthmani", "mushaf-indo-pak", "mushaf-warsh"),
      },
      {
        name: "e-Quran", url: "https://e-quran.com/",
        description: "Surah introductions, outlines and reports on revelation, and contextual meanings in the [Quran Dictionary](/quran/dictionary).",
        contributions: [{ book: "quran-dictionary", material: "Contextual meanings", url: "https://e-quran.com/indx-word.html" }],
      },
      {
        name: "Quran.com", url: "https://quran.com/",
        description: "Manzil boundaries for navigating the Quran.",
      },
      {
        ...quranCorpus,
        description: "Word meanings and grammatical analysis for [Quran Study](/quran/1/1) and the [Quran Dictionary](/quran/dictionary).",
        contributions: works("Word meanings and grammar", "quran-dictionary"),
      },
      {
        name: "Quranpedia", url: "https://quranpedia.net/",
        description: "The page-by-page notes on the ten readings come from [فرش القراءات العشر من طريق الشاطبية والدرة](https://files.quranpedia.net/attachments/documents/BOOK_27159_1.pdf) by أبو العلاء محمد أبو العلاء.",
      },
      {
        name: "SurahQuran", url: "https://surahquran.com/",
        description: "Arabic [dictionary entries](/quran/dictionary) and explanations of variant readings for individual ayat.",
        contributions: works("Arabic definitions", "quran-dictionary"),
      },
      {
        name: "Tanzil", url: "https://tanzil.net/",
        description: "The alternate Arabic text used when copying Quran passages.",
      },
    ],
  },
  {
    id: "recitations", name: "Recitations", contributors: [
      {
        name: "NQuran", url: "https://www.nquran.com/",
        description: "Scripts and recordings for comparing transmissions of an ayah in [Quran Study](/quran/2/3).",
      },
      {
        name: "QuranicAudio", url: "https://quranicaudio.com/",
        description: "Recordings by Faris Abbad, Abdullah Awwad al-Juhani, Aziz Alili, Mahmud Ali al-Banna, Khalid al-Jalil, Nasir al-Qatami and Sahl Yasin.",
      },
      {
        name: "Tarteel", url: "https://tarteel.ai/",
        description: "Recordings by Yasir al-Dusari, Mahmud Khalil al-Husari, Muhammed Siddiq al-Minshawi, Abd al-Rahman al-Sudays and Saud al-Shuraym.",
      },
    ],
  },
  {
    id: "contributors", name: "Original contributions", contributors: [
      {
        name: "Abu Amina Elias", url: "https://www.abuaminaelias.com/dailyhadithonline/",
        description: "Selected English hadith titles, including the heading for [Bukhari 19](/bukhari:19).",
        contributions: works("Selected English titles", 1),
      },
      {
        name: "Adnan Mukhtar (IslamDB)",
        description: "Wrote the [Easy Tajwid](/quran/tafsir/easy-tajwid) lessons and [notes on hadith](/sharh/mukhtar), compiled [The Hadith Index](/index) by topic, and linked reports in [Nawawi’s Forty](/nawawi40) and [Ibn Rajab’s collection](/ibnrajab50) to sources including [Bukhari](/bukhari) and [Muslim](/muslim).",
        contributions: [
          ...works("Original lessons", 100348),
          ...works("Notes", 100426),
          ...works("Topical index", 100434),
          ...works("Report links", 57, 100428),
        ],
      },
      {
        name: "Muhammad Abdul Rahman", url: "https://arqadhi2.blogspot.com/",
        description: "Transcription of [Yasir Qadhi’s Seerah lectures](/yqsirah).",
        contributions: works("Transcription", 100427),
      },
      {
        name: "Shuayb al-Arnaut and colleagues",
        description: "Critical notes on [Musnad Ahmad](/sharh/ahmad-arnaut) in the Muassasat al-Risalah edition.",
        contributions: works("Critical notes", 100409),
      },
    ],
  },
];

export const bookCredits = new Map<BookKey, { material: string; name: string; url?: string }[]>();
for (const {contributors} of sourceSections) {
  for (const {name, url, contributions} of contributors) {
    for (const credit of contributions ?? []) {
      const list = bookCredits.get(credit.book) ?? [];
      list.push({ name, material: credit.material, url: credit.url ?? url });
      bookCredits.set(credit.book, list);
    }
  }
}

import { contributors } from "./content-sources";

function source(key: keyof typeof contributors, label?: string) {
  const contributor = contributors[key];
  return "url" in contributor ? `[${label ?? contributor.name}](${contributor.url})` : contributor.name;
}

export const sourceSections = [
  {
    id: "quran-study", name: "Quran", entries: [
      {
        id: "mushaf", title: "Text and Mushaf",
        description: `The [Mushaf](/quran/page/1) uses the ${source("digitalKhatt")} layout based on the King Fahd Complex’s 1421 AH printing. Manzil boundaries come from ${source("quranCom")}. ${source("tanzil")} provides the alternate Arabic text for copying passages.`,
      },
      {
        id: "translations", title: "Translations",
        description: `${source("alim")} supplied [Yusuf Ali’s translation](/quran/yusuf-ali). ${source("quranEnc")} supplied the [Saheeh International](/quran/en-saheeh-intl), [Rowwad Center](/quran/en-rowwad) and [Hilali-Khan](/quran/en-hilali-khan) editions. Tarteel’s ${source("qul")} supplied a selection of [translations](/books?translation).`,
      },
      {
        id: "tafsir", title: "Tafsir",
        description: `Arabic commentaries include [al-Tafsir al-Muharrar](/quran/tafsir/dorar-t) from ${source("dorar")} and [al-Tafsir al-Manar](/quran/tafsir/rida) from ${source("shamela")}. ${source("quranEnc")} supplied [al-Shawi](/quran/tafsir/shawi) and [al-Yasir](/quran/tafsir/yasir). Selected tafsirs also came from ${source("qul", "QUL")}.`,
      },
      {
        id: "english-commentary", title: "English commentary",
        description: `[Yusuf Ali’s notes](/quran/yusuf-ali) come from ${source("alim")}. ${source("islamicStudies")} supplied the translations and commentary for [Dawat al-Quran](/quran/tafsir/dawat) and [Ishraq al-Maani](/quran/tafsir/ishraq). ${source("mquran")} supplied [Ali Ünal’s translation and notes](/quran/tafsir/unal).`,
      },
      {
        id: "word-meanings", title: "Word meanings and grammar",
        description: `The ${source("corpus")} provides word meanings and grammar for [Quran Study](/quran/1/1) and the [Quran Dictionary](/quran/dictionary). [Gharib al-Quran](/quran/dictionary) combines four works from [Quranpedia](https://quranpedia.net/dumps) with al-Khudayri’s fuller explanations from QuranEnc. Contextual meanings come from ${source("eQuran")} and Arabic definitions from ${source("surahQuran")}. The Grammar tab uses [The Quranic Treebank](https://github.com/NoorBayan/Quranic) by NoorBayan via ${source("quranpedia")}.`,
      },
      {
        id: "surahs", title: "Surah introductions and related ayat",
        description: `${source("eQuran")} supplied surah outlines, introductions and reports on revelation. [Quranpedia’s surah data](https://quranpedia.net/dumps) (2026-12-22) added overviews, names, objectives, thematic ranges, virtues, Prophetic practice, revelation reports and traditional ayah counts. The brief uses the reader’s ayah total and Quranpedia’s classification, word count and revelation order. Introductions for [Ibn Kathir](/quran/tafsir/ibn-kathir) and [Maududi](/quran/tafsir/maududi) come from ${source("alim")}. ${source("mukhtasar")} provided the introductions and objectives in [its tafsir](/quran/tafsir/mokhtasar). ${source("qul", "QUL")} supplied links between [similar ayat](/quran/1/1).`,
      },
      {
        id: "qiraat", title: "Qira’at",
        description: `The page notes on the ten readings come from [فرش القراءات العشر من طريق الشاطبية والدرة](https://files.quranpedia.net/attachments/documents/BOOK_27159_1.pdf) by أبو العلاء محمد أبو العلاء via ${source("quranpedia")}. Word notes use [Quranpedia’s Qiraat data](https://quranpedia.net/dumps) (2026-12-22) where the word and transmitter groups match ${source("surahQuran")}. Other word notes retain the SurahQuran explanations. ${source("nquran")} provides scripts and recordings for comparing Qiraat in [Quran Study](/quran/2/3).`,
      },
      {
        id: "recitations", title: "Quran recordings",
        description: `${source("quranicAudio")} supplied recordings by Faris Abbad, Abdullah Awwad al-Juhani, Aziz Alili, Mahmud Ali al-Banna, Khalid al-Jalil, Nasir al-Qatami and Sahl Yasin. ${source("tarteel")} supplied recordings by Yasir al-Dusari, Mahmud Khalil al-Husari, Muhammed Siddiq al-Minshawi, Abd al-Rahman al-Sudays and Saud al-Shuraym.`,
      },
    ],
  },
  {
    id: "hadith", name: "Hadith", entries: [
      {
        id: "collections", title: "Collections",
        description: `${source("hdith")} supplied Arabic collections including [Musannaf Ibn Abi Shaybah](/ibnabishaybah) and [Musannaf Abd al-Razzaq](/abdalrazzaq). Arabic editions of [Bulugh al-Maram](/bulugh), [Riyad al-Salihin](/riyad) and [Topical Musnad Ahmad](/ahmad-topical) came from ${source("shamela")}. ${source("turath")} supplied the Arabic text and scanned edition of [Fada’il al-A‘mal](/fadail). ${source("sunnah")} supplied [Shamail](/shamail) and selected reports in Riyad al-Salihin.`,
      },
      {
        id: "headings", title: "Chapter headings and hadith titles",
        description: `Chapter headings for the six major collections and [Muwatta Malik](/malik) come from ${source("sunnah")}. ${source("abuAmina")} wrote selected English titles, including the heading for [Bukhari 19](/bukhari:19).`,
      },
      {
        id: "sharh", title: "Commentary",
        description: `Arabic commentaries include [Fatḥ al-Bārī](/sharh/bukhari-ibnhajar) from ${source("hdith")} and [Sharḥ Riyad al-Salihin](/sharh/riyad-uthaymin) from ${source("shamela")}. ${source("dorar")} supplied selected [hadith explanations](/sharh/dorar-s). The English text of [Khasail Nabawi](/sharh/shamail-kandhlawi) comes from ${source("interIslam")}.`,
      },
      {
        id: "grading", title: "Narrators, grades and parallel reports",
        description: `${source("hdith")} supplied narrator records, grades and parallel reports. The grading notes for [Musnad Ahmad](/ahmad) came from ${source("shamela")}. ${source("arnaut")} wrote the [critical notes](/sharh/ahmad-arnaut) in the Muassasat al-Risalah edition.`,
      },
    ],
  },
  {
    id: "adhkar", name: "Adhkar and supplications", entries: [
      {
        id: "daily-supplications", title: "Daily supplications",
        description: `[Hisn al-Muslim](/hisn), [al-Adhkar](/adhkar) and [Morning and Evening Routines](/yawm-laylah) come from ${source("shamela")}. ${source("alukah")} provided the PDF edition of [al-Mujtaba](/mujtaba).`,
      },
      {
        id: "adhkar-commentary", title: "Commentary and annotations",
        description: `${source("shamela")} supplied [Sharh Hisn al-Muslim](/sharh/sharh-hisn) and the [commentary](/sharh/sharh-100431) and [annotations](/sharh/sharh-100432) on al-Adhkar.`,
      },
    ],
  },
  {
    id: "history", name: "History and Sirah", entries: [
      {
        id: "historical-works", title: "Historical works",
        description: `${source("islamweb")} supplied the Arabic text of [Islamic History](/history). The Arabic text of [Sirah Ibn Hisham](/ibnhisham) comes from ${source("hdith")}.`,
      },
      {
        id: "lectures", title: "Lecture transcripts",
        description: `${source("abdulRahman")} transcribed [Yasir Qadhi’s Seerah lectures](/yqsirah).`,
      },
    ],
  },
  {
    id: "contributors", name: "Lessons, notes and indexes", entries: [
      {
        id: "original-work", title: "Tajwid lessons and hadith study aids",
        description: `${source("islamDB")} wrote the [Easy Tajwid](/quran/tafsir/easy-tajwid) lessons and [notes on hadith](/sharh/mukhtar), compiled [The Hadith Index](/index) by topic, and linked reports in [Nawawi’s Forty](/nawawi40) and [Ibn Rajab’s collection](/ibnrajab50) to sources including [Bukhari](/bukhari) and [Muslim](/muslim).`,
      },
    ],
  },
];

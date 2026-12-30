export const helpGuides = {
  markdown: {
    path: "/help/markdown", title: "Markdown guide",
    description: "Format notes, Community articles, and posts with Markdown. Compare what you type with the result, including Arabic text, quotations, tables, and footnotes.",
  },
  notebook: {
    path: "/help/notebook", title: "My Notebook guide",
    description: "Write and organize notes as you read, or install Notebook to write in its own window.",
  },
  sampler: {
    parent: "notebook" as const,
    path: "/help/notebook/sampler", title: "Notebook Sampler",
    searchTitle: "Take Notes on the Quran and Hadith",
    description: "Take Quran and Hadith notes on Hadith Unlocked. Prepare a khutbah or halaqah, compare scholarly sources, or keep a personal study journal. Try it without signing in.",
  },
  community: {
    path: "/help/community", title: "Community guide",
    description: "Find contributors, join discussions, publish posts and articles, and manage your public profile.",
  },
  quran: {
    path: "/help/quran", title: "Quran study and Mushaf guide",
    description: "Find an ayah, read its tafsir, listen to Quran audio, and practice memorization on a Mushaf page.",
  },
  qiraat: {
    path: "/help/qiraat", title: "Qiraat",
    description: "Explore the ten readings of the Quran, their transmitters and how words differ from Ḥafṣ.",
  },
  riwayat: {
    parent: "qiraat" as const,
    path: "/help/riwayat", title: "Where Qiraat differ from Ḥafṣ",
    description: "Compare word forms, vowels, additions and omissions. Select a word or transmitter to open the ayah in the Mushaf.",
  },
  hadith: {
    path: "/help/hadith", title: "Hadith detail guide",
    description: "Read a hadith in context, trace its narrators, compare scholarly grades, and open related narrations and explanations.",
  },
  mudhakkir: {
    path: "/help/mudhakkir", title: "Mudhakkir guide",
    description: "Practice reciting from memory, grade an ayah, and choose when and how much to review.",
  },
  dictionary: {
    path: "/help/dictionary", title: "Quran Dictionary guide",
    description: "Look up an Arabic word or root, compare its forms, and see how its meaning changes from one ayah to another.",
  },
  epub: {
    path: "/help/epub", title: "EPUB reader guide",
    description: "Open a book in your browser, turn pages, adjust the text size, and bookmark a passage. You can also download a copy.",
  },
};

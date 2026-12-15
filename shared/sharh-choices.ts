type Work = Record<string, any>;

const familiarNames: Record<string, string> = {
  "Ibn Hajar al-Asqalani": "Ibn Hajar",
  "Badr al-Din al-Ayni": "al-Ayni",
  "Muhammad Ibn Uthaymin": "Ibn Uthaymin",
};
function author(entry: Work) {
  const name = entry.authorShortName_en?.trim();
  return familiarNames[name] || name || entry.authorShortName?.trim() ||
    (entry.shortName_en === "Annotations to the al-Arnaut edition of Al-Adhkar" ? "al-Arnaut edition" : entry.shortName_en || entry.shortName || entry.alias);
}

export function sharhChoices(entries: Work[]) {
  const names = entries.map(author);
  return entries.map((entry, index) => {
    const name = names[index];
    const title = entry.shortName_en || entry.shortName;
    const multipleWorks = entries.some((other, i) => other.alias !== entry.alias && names[i] === name);
    return {
      label: multipleWorks && title && name !== title ? name + " · " + title : name,
      author: entry.authorShortName_en, authorAr: entry.authorShortName, arabic: entry.shortName,
      search: [entry.alias, title, entry.name_en, entry.author_en, entry.author].join(" "),
    };
  });
}

import { digits } from "../../../../shared/verse-script";
import { tableExample } from "./slash-blocks";
import { normalizeCommand, showArabic } from "./slash-arabic";

type Entry = {
  id: string;
  title: string;
  name: string;
  label: string;
  description: string;
  explanation: string;
  action?: string;
  alias?: string;
  shortcut?: string;
  example?: string;
  sample?: string;
};
const groups: { en: string; ar: string; entries: Entry[] }[] = [
  {
    en: "Research",
    ar: "البحث",
    entries: [
      {
        id: "quran",
        title: "Search Quran",
        name: "قرآن",
        label: "البحث في القرآن",
        description:
          "Search ayat by text or reference without tafsir. Select Arabic, translation, both or a link before inserting.",
        explanation:
          "ابحث في الآيات بالنص أو المرجع دون التفسير. اختر العربية أو الترجمة أو كليهما أو رابطًا.",
        alias: "q",
        shortcut: "ق",
        example: "/q patience or /q 2:153-157",
        sample: "/ق الصبر",
      },
      {
        id: "hadith",
        title: "Search Hadith",
        name: "حديث",
        label: "البحث في الحديث",
        description:
          "Search hadith by wording or collection and number, without commentary. Choose a result to insert a linked quotation.",
        explanation:
          "ابحث بلفظ الحديث أو باسم الكتاب ورقم الحديث دون الشروح، ثم اختر نتيجة لإدراجها مع رابط المصدر.",
        alias: "h",
        shortcut: "ح",
        example: "/h intentions or /h bukhari 1",
        sample: "/ح البخاري ١",
      },
      {
        id: "note",
        title: "Link a note",
        name: "ملاحظة",
        label: "ربط ملاحظة",
        description:
          "Type part of a saved note title, then choose a match to insert an internal link.",
        explanation:
          "اكتب جزءًا من عنوان ملاحظة محفوظة ثم اخترها لإدراج رابط داخلي.",
        alias: "n",
        shortcut: "م",
        example: "/note Ramadan",
        sample: "/م رمضان",
      },
      {
        id: "footnote",
        title: "Insert footnote",
        name: "حاشية",
        label: "إدراج حاشية",
        description:
          "Insert a numbered reference at the cursor. Type over the selected footnote text below the paragraph.",
        explanation:
          "أدرج رقم الحاشية عند المؤشر ثم اكتب نصها مكان النص المحدد أسفل الفقرة.",
      },
      {
        id: "help",
        title: "Search all Help",
        name: "مساعدة",
        label: "البحث في المساعدة",
        description:
          "Browse commands by category or type a phrase. Press Enter for all matches or select a suggestion to open one topic.",
        explanation:
          "تصفّح الأوامر حسب الفئة أو اكتب عبارة. اضغط Enter لعرض كل النتائج أو اختر موضوعًا لقراءته.",
        alias: "?",
        shortcut: "س",
        example: "/help footnotes",
        sample: "/س حاشية",
      },
    ],
  },
  {
    en: "Basic blocks",
    ar: "العناصر الأساسية",
    entries: [
      {
        id: "table",
        title: "Table",
        name: "جدول",
        label: "إدراج جدول",
        description:
          "Use the arrows or tap a cell to pick a size. Press Enter to accept 3 × 3. Type /table 3x4 to skip the grid. The first of the four rows is the header.",
        explanation:
          "حدّد الحجم بالأسهم أو باللمس. اضغط Enter لقبول ثلاثة أعمدة وثلاثة صفوف، أو اكتب /جدول ٣×٤ لإدراج ثلاثة أعمدة وأربعة صفوف تشمل صف العناوين.",
      },
      {
        id: "todo",
        title: "To-do list",
        name: "مهمة",
        label: "قائمة مهام",
        description:
          "Replace the selected task label. Use [x] in place of [ ] to mark it complete.",
        explanation:
          "اكتب المهمة مكان النص المحدد. استبدل [ ] بالرمز [x] عند إنجازها.",
      },
      {
        id: "toggle",
        title: "Toggle list",
        name: "طي",
        label: "قسم قابل للطي",
        description:
          "Replace the summary and body. Select the summary in preview to expand or collapse the text.",
        explanation:
          "عدّل العنوان والنص، ثم اضغط على العنوان في المعاينة لإظهار النص أو إخفائه.",
      },
      {
        id: "bullet",
        title: "Bullet list",
        name: "قائمة",
        label: "قائمة نقطية",
        description:
          "Start a bulleted list. Press Enter for another item or Tab to nest an item.",
        explanation:
          "ابدأ قائمة نقطية. اضغط Enter لإضافة عنصر أو Tab لإدراجه في قائمة فرعية.",
        action: "insertUnorderedList",
      },
      {
        id: "number",
        title: "Numbered list",
        name: "ترقيم",
        label: "قائمة مرقمة",
        description:
          "Start a numbered list. Press Enter to continue the sequence.",
        explanation: "ابدأ قائمة مرقمة واضغط Enter لمتابعة الترقيم.",
        action: "insertOrderedList",
      },
      {
        id: "quote",
        title: "Quotation",
        name: "اقتباس",
        label: "اقتباس",
        description:
          "Turn the current line into a quotation. Start another quoted line with >.",
        explanation:
          "حوّل السطر الحالي إلى اقتباس. ابدأ سطرًا آخر بالرمز > لمتابعة الاقتباس.",
        action: "formatBlock",
      },
      {
        id: "divider",
        title: "Insert divider",
        name: "فاصل",
        label: "إدراج فاصل",
        description:
          "Separate the surrounding paragraphs with a horizontal rule.",
        explanation: "افصل بين الفقرتين بخط أفقي.",
      },
      {
        id: "date",
        title: "Current date",
        name: "تاريخ",
        label: "تاريخ اليوم",
        description:
          "Insert today’s Gregorian date using your device’s local time. The date stays fixed.",
        explanation:
          "أدرج تاريخ اليوم الميلادي بحسب توقيت جهازك. لا يتغير التاريخ بعد إدراجه.",
      },
      {
        id: "time",
        title: "Current time",
        name: "وقت",
        label: "الوقت الحالي",
        description:
          "Insert the current local time. It stays fixed when you reopen the note.",
        explanation:
          "أدرج الوقت المحلي الحالي. لا يتغير الوقت عند إعادة فتح الملاحظة.",
      },
    ],
  },
  {
    en: "Formatting",
    ar: "التنسيق",
    entries: [
      ...Array.from({ length: 6 }, (_, index) => {
        const level = index + 1,
          n = digits(level);
        return {
          id: "h" + level,
          title: "Heading " + level,
          name: "عنوان" + n,
          label: "عنوان " + n,
          shortcut: "ع" + n,
          action: "style",
          description:
            "Make this line a level " +
            level +
            " heading. It appears in the note outline and table of contents.",
          explanation:
            "حوّل السطر إلى عنوان من المستوى " +
            n +
            " ليظهر في مخطط الملاحظة وفهرسها.",
        };
      }),
      {
        id: "highlight",
        title: "Highlight text",
        name: "تمييز",
        label: "تمييز النص",
        description:
          "Replace the selected placeholder with the words to highlight. Keep the double equals signs around them.",
        explanation:
          "اكتب الكلمات المراد تمييزها مكان النص المحدد واترك علامتي المساواة على كل جانب.",
      },
      {
        id: "prophetic",
        title: "Prophetic speech",
        name: "نبوي",
        label: "كلام النبي ﷺ",
        description:
          "Type the Prophet’s words between the single asterisks to apply prophetic speech formatting.",
        explanation:
          "اكتب كلام النبي ﷺ بين النجمتين ليظهر بتنسيق الحديث النبوي.",
        action: "propheticSpeech",
      },
      {
        id: "subtext",
        title: "Subtext",
        name: "صغير",
        label: "نص صغير",
        description:
          "Make the current line smaller for a caption, source credit or brief aside.",
        explanation: "صغّر السطر الحالي لكتابة تعليق أو نسبة النص إلى مصدره.",
        action: "style",
      },
      {
        id: "callout",
        title: "Callout",
        name: "تنبيه",
        label: "تنبيه",
        description:
          "Replace the title and body of a note box to draw attention to a detail.",
        explanation:
          "اكتب عنوانًا ونصًا في صندوق التنبيه للفت النظر إلى تفصيل مهم.",
      },
      {
        id: "tip",
        title: "Tip",
        name: "نصيحة",
        label: "نصيحة",
        description:
          "Insert a tip box and replace its title and text with a suggestion.",
        explanation: "أدرج صندوق نصيحة ثم عدّل العنوان والنص.",
      },
      {
        id: "warning",
        title: "Warning",
        name: "تحذير",
        label: "تحذير",
        description: "Insert a warning box with an editable title and message.",
        explanation: "أدرج صندوق تحذير ثم عدّل العنوان والرسالة.",
      },
      {
        id: "parallel",
        title: "Parallel Arabic and English",
        name: "متوازي",
        label: "نصان متوازيان",
        description:
          "Place English on the left and Arabic on the right. Keep the two vertical bars between the texts.",
        explanation:
          "ضع النص العربي يمينًا والإنجليزي يسارًا واترك الخطين العموديين بين النصين.",
      },
      {
        id: "columns",
        title: "Parallel columns",
        name: "أعمدة",
        label: "نصان متوازيان",
        description:
          "Use the same bilingual layout as /parallel. Replace the text on each side of the two vertical bars.",
        explanation:
          "استخدم تنسيق /متوازي نفسه للنصين العربي والإنجليزي. عدّل النص على جانبي الخطين العموديين.",
        action: "parallel",
      },
    ],
  },
  {
    en: "Media",
    ar: "الوسائط",
    entries: [
      {
        id: "image",
        title: "Upload image",
        name: "صورة",
        label: "رفع صورة",
        description:
          "Choose an image from your device to upload and display at the cursor.",
        explanation: "اختر صورة من جهازك لرفعها وعرضها عند المؤشر.",
        action: "uploadImage",
      },
      {
        id: "file",
        title: "Attach file",
        name: "ملف",
        label: "إرفاق ملف",
        description:
          "Choose a file from your device to insert an attachment link.",
        explanation: "اختر ملفًا من جهازك لإدراج رابط للمرفق.",
        action: "uploadFile",
      },
      {
        id: "link",
        title: "Insert link",
        name: "رابط",
        label: "إدراج رابط",
        description:
          "Enter a web address, then edit the link label in square brackets.",
        explanation: "أدخل عنوان الموقع ثم عدّل نص الرابط بين القوسين المربعين.",
      },
    ],
  },
  {
    en: "Advanced",
    ar: "متقدم",
    entries: [
      {
        id: "toc",
        title: "Table of contents",
        name: "محتويات",
        label: "جدول المحتويات",
        description:
          "Build a linked contents list from the headings in this note. Add headings first if the list is empty.",
        explanation:
          "أنشئ فهرسًا بروابط لعناوين الملاحظة. إذا كان الفهرس فارغًا فأضف عناوين.",
      },
      {
        id: "definition",
        title: "Definition",
        name: "تعريف",
        label: "تعريف مصطلح",
        description:
          "Replace the term on the first line and write its meaning after the colon on the next line.",
        explanation:
          "اكتب المصطلح في السطر الأول ومعناه بعد النقطتين في السطر التالي.",
      },
      {
        id: "code",
        title: "Code block",
        name: "كود",
        label: "كتلة برمجية",
        description:
          "Paste literal text between the fences. Add a language name after the opening fence for syntax highlighting.",
        explanation:
          "الصق النص بين سطري التحديد وأضف اسم لغة البرمجة في نهاية السطر الأول لتلوين الشيفرة.",
      },
      {
        id: "diagram",
        title: "Mermaid diagram",
        name: "مخطط",
        label: "مخطط انسيابي",
        description:
          "Edit the Mermaid flowchart labels and arrows. Move the cursor outside the block to render it.",
        explanation:
          "عدّل أسماء العقد والأسهم في مخطط Mermaid ثم انقل المؤشر خارج الكتلة لعرضه.",
      },
      {
        id: "private",
        title: "Private annotation",
        name: "خاص",
        label: "تعليق خاص",
        description:
          "Write between the two lines marked %%. Sharing and printing omit this block. The note and downloaded Markdown still include it.",
        explanation:
          "اكتب بين السطرين المميزين بالرمز %%. يُحذف هذا الجزء عند المشاركة والطباعة ويبقى في الملاحظة وملف Markdown المنزّل.",
      },
    ],
  },
];

export const commandOptions = groups.flatMap((group) =>
  group.entries.map((entry) => {
    const { id, title, name, label, alias, shortcut, example, sample } = entry;
    return {
      ...entry,
      en: {
        category: group.en,
        title,
        command: id,
        detail: "/" + id + (alias ? " · /" + alias : ""),
        example: id === "table" ? tableExample[0] : example,
      },
      ar: {
        category: group.ar,
        title: label,
        command: id,
        detail: showArabic("/" + name + (shortcut ? " · /" + shortcut : "")),
        example:
          id === "table"
            ? showArabic(tableExample[1])
            : sample && showArabic(sample),
      },
      names: [name, ...(shortcut ? [shortcut] : [])].map(normalizeCommand),
    };
  }),
);
export const commands = new Map(
  commandOptions.map((entry) => [entry.id, entry]),
);
export function commandName(token: string) {
  const normalized = normalizeCommand(token);
  return (
    commandOptions.find(
      (entry) => entry.alias === normalized || entry.names.includes(normalized),
    )?.id ?? normalized
  );
}

function topics(arabic: boolean) {
  return commandOptions.map((entry) => {
    const { en, ar, description, explanation, example, sample } = entry;
    const local = arabic ? ar : en,
      other = arabic ? en : ar;
    return {
      title: local.detail + " — " + local.title,
      category: local.category,
      guide: local.category,
      keywords: [
        other.title,
        other.detail,
        other.category,
        arabic ? "أوامر الملاحظات" : "Notebook commands",
      ].join(" "),
      body: arabic
        ? showArabic(explanation + (sample ? "\n\nجرّب " + sample : ""))
        : description + (example ? "\n\nTry " + example : ""),
    };
  });
}
export const commandTopics = topics(false);
export const arabicTopics = topics(true);

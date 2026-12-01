# Tafsir reading navigation

Tafsir passages reuse the source-heading rail used by Hadith and History readers. The rail names the current work and surah, links adjacent surahs, indents subsection labels and highlights the reader’s active subsection. An offscreen active row scrolls into the rail independently of the page. At 1440px, the Tafsir and Bukhari rails measured 359px wide, with 14px Inter Display labels, a 19.6px line height, #20263a text and a #e3e5ea selected background. On phones, the shared Headings menu exposes the current row and starts. Escape returns focus to the menu trigger.

Choosing a subsection opens its own first ayah. For Ibn Kathir, “Prayer for guidance on the straight path” opens 1:6. The production subsection resolves to the parent at 1:1. The local target matches the subsection label and Back returns to the prior passage. The work switcher follows the current authored entry, keeping the selected ayah across differing ranges. Scroll can load earlier or later entries. The explicit previous and next links follow the work’s order.

[Shared rail](../../../shared/book-headings.md) · [Shared switcher](../../../shared/commentary-book-switcher.md) · [Desktop passage](../evidence/local-1440-ibnkathir11.webp)

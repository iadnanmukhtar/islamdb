# Contents filter

**Proposed for Hadith and history book contents. Owner approval pending.** The approved Quran contents filter supplies the reference.

The funnel, search input and clear action share one bordered control. Reserving the clear action’s space keeps both the outer control and its text input stable as the query changes. Empty, populated and unmatched states retain the same height and width. Clearing restores the outline and returns focus to the field.

At 390px the book heading filter is 340px wide and 34px high below the bilingual page title. At 1440px it fills the desktop contents rail at approximately 334px by 34px. This placement supports nested heading matches in hadith and history works. The Quran contents filter applies the same visual treatment to its selected contents view.

[Bukhari filtered on phone](../features/hadith-book-contents/evidence/390-bukhari-subheading.webp) · [Desktop](../features/hadith-book-contents/evidence/1440-bukhari-subheading.webp) · [Quran contents](../../../client/src/features/quran/quran-toc.tsx)

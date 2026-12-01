# Hadith and history passage card

The title, source reference, passage, and actions belong to one record across [book reading](../features/hadith-history-reader/README.md) and the [contents reminder](../features/hadith-book-contents/components/book-reminder.md). Position English before Arabic on phones and alongside the right-to-left Arabic on desktop. Bilingual reminder and detail cards offer their own language controls. Chapter cards follow the section’s shared language control. Single-language cards use the available reading width. In an Arabic-only card, keep the actions with the Arabic text.

The source link uses the established reader blue (#185d96). Section references follow the passage type, with 15px English text at both widths. Numbered History and Sirah references open their passage in the chapter stream. The English Hadith info link opens its numbered detail. Keep Hadith source evidence in the placements that supply it.

Both widths were reviewed using Bukhari 1, Islamic History 633 and the English-only YQ Sirah record 1. Guest bookmark feedback and share dialogs were opened in their actual reading placement. A controlled contents reminder with English fields removed exercised Arabic-only rendering.

## Numbered Hadith detail restoration

UX QA accepted the restoration on build `ksrdKfxD`. Numbered Hadith details retain the previously reviewed bilingual columns, reference, grade, context and action placement even on a sparse report. Hiding English on the full Hadith detail preserves that placement’s original toolbar behavior. The shared chapter and reminder language treatments above apply in their own placements.

Chrome viewport screenshots for Bukhari 1, Bukhari 41, Ahmad 2331 and Ibn Rajab 11 matched the pre-parity reader pixel for pixel at both 390px and 1440px. Checks also matched computed text styles, reference destinations, visible actions, language switching and metadata sections. The Bukhari and Ibn Hisham chapter excerpts retained their respective source destinations and usable return paths. This restores the previously reviewed detail design.

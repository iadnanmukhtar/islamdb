# Tafsir book contents

Independent UX QA accepted the reader-facing candidate on client-DNOEL31p.js with client-BQS266vu.css. The owner’s design decision is pending. Chrome exercised at 390 × 844 and 1440 × 900.

Readers can identify a work, open its details, start with its first available passage, or find commentary by Juz, Surah or Manzil. Each list uses the same work and canonical passage boundaries. The right-hand [shared book heading rail](../../shared/book-headings.md) follows the active outline and exposes the search box on desktop. On phones the filter appears below the work title. [Work details and actions](components/work-heading.md) · [Division outline](components/division-outline.md) · [Shared text sizing](../../shared/quran-contents-type.md).

| Record and condition | Production observation | Finished local result |
| --- | --- | --- |
| Books catalog → Baghawi | Linked commentary opens its named contents page | Pass. The catalog link opened Baghawi’s Juz list on phone and desktop. |
| Baghawi with details closed and open | Bilingual book title, size, author, death, school, description and Start reading | Pass at both widths. Start reading opens 1:1–7. |
| Baghawi, every division and expanded heading | 30 Juz, 1,604 Surah and passage rows, 7 Manzils | Pass. Every cell’s text, row order and link destination matched. |
| Easy Tajwid, limited coverage | Juz 30, Surahs 111–114, Manzil 7 | Pass. All 14 rows including their passages and destinations matched. |
| Mokhtasar, authored introduction | Introduction precedes the 114 Surahs | Pass. All 1,642 rows and destinations matched. |
| Baghawi, keyboard or pointer | Mode-specific search and collapsible Surahs | Pass. Matched a single passage, reached the empty result and cleared at stable width. Back/Forward restored the expanded Surah after opening its passage. |
| Baghawi, desktop rail and phone navigation | Heading links follow the active mode. Quran Navigate uses Baghawi. Adjacent works are Samaani and Zamakhshari. | Pass. An active heading near the end scrolled into the rail viewport. The phone search remained accessible. The drawer closed with Escape and released its backdrop. |
| Quran and Baghawi, English and Arabic | Owner requested matching Juz/Manzil sizing through the Surahs hierarchy | Pass for all three columns at both widths, including the first nested subsection. |

The audit covered 3,297 outline rows. Tests used a guest session. Physical devices and screen readers were outside the browser review.

[Local desktop](evidence/local-1440.webp) · [Local phone](evidence/local-390.webp) · [Production desktop](evidence/live-1440.webp)

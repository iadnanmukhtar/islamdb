# Headings navigation

Use this row directly beneath the masthead throughout a Hadith, History or Sirah book reader. It gives the reader their current position and opens the outline. The owner's Community picker reference establishes the white surface, muted left label, dark right-aligned selection, simple chevron and pale divider. The row stays visible as the reader scrolls.

On a 390px phone the trigger is 44px tall. Headings measures 15.83px, while the current title measures 15px at medium weight. The opening Bukhari title occupies 272px and ends with an ellipsis. Its full wording remains available in the open outline and accessible control name. At 1440px the same title fits in full at 16.2px. Both affordances share a single control. Its keyboard focus outline encloses the row.

Opening Headings reveals Print book and a scrollable outline. Keep the source number, English title and right-to-left Arabic title together. A gray background and blue leading rule identify the active row. The desktop contents rail follows the same heading. The chevron points up while the menu is open. Escape closes the menu and returns focus to Headings.

| Acceptance check | Result on local build `qV8IF89z` |
| --- | --- |
| Keep the left label and chevron visible as a long title truncates on a phone and fits on desktop. | Passed at 390px and 1440px in Bukhari §1.1. All reviewed routes fit the viewport. |
| Expose the complete title, bilingual links and Print book from the same control using touch or keyboard. | Passed with a phone tap and desktop Enter. Escape returned focus at both widths. Functional QA also verified focus on returning from Print. |
| Update the visible title and menu selection as the reader crosses a heading and returns. | Passed for section boundaries and nested Bukhari headings in §65.2. Subsections tracked in both directions within the same page. Opening the long list positioned its selected row in view. |
| Preserve heading identity on direct entry, outline navigation and Back/Forward. | Passed for the Ibn Hisham genealogy and method sections, Islamic History 633, YQ Sirah 1, Riyad §0.01, and flat Nawawi chapter 1. |

| State | Phone | Desktop |
| --- | --- | --- |
| Bukhari §1.1 opening | [390px](../evidence/headings-390-closed.webp) | [1440px](../evidence/headings-1440-closed.webp) |
| Ibn Hisham §1.1 outline | [390px](../evidence/headings-390-open.webp) | [1440px](../evidence/headings-1440-open.webp) |

UX QA accepted the component. Owner design approval is pending. [Local Bukhari reader](http://127.0.0.1:3006/bukhari/1/1) · [Local Ibn Hisham reader](http://127.0.0.1:3006/ibnhisham/1/1) · [Functional verification](../../../../screens/features/hadith-history-reader/components/headings-subnav.md) · [Reader implementation](../../../../../client/src/features/hadith/hadith-pages.tsx)

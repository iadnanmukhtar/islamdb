# Shared item actions

The owner selected the Margin ink layout and subsequently removed its overline throughout the site. Use whitespace above the compact row of bare icons on the reading surface. Counts sit beside the actions they describe. The row fits beside a short source reference where space allows and moves beneath it on a narrow screen.

The study used a Hadith card and an ayah to show how this arrangement accommodates different sets of actions. Reuse the arrangement wherever readers encounter equivalent item actions. Keep each item’s available actions, order and destinations. The existing [shared reading actions](../../../client/src/features/reader/reading-actions.tsx) and [explanation actions](../../../client/src/features/hadith/explanation-actions.tsx) provide representative consumers.

## Soft Outline

The owner selected **Soft Outline** for interface icons throughout IslamDB. The [approved study](../explorations/item-actions/icon-studies.html) shows its rounded terminals and joins, generous openings, monochrome ink and 1.65-unit stroke on a 24-unit drawing grid. In the study the icons render at 20 px in action rows. The larger control around each glyph provides the touch target.

Fill the bookmark and heart when selected. On Community profiles, the filled person and check indicate following, and the filled envelope indicates enabled email updates. Keep the visible text alongside these profile actions. An inline disclosure points down to expand and up to collapse. The [full-screen symbol](evidence/soft-outline/full-screen-glyph.png) places two diagonal arrows inside a rounded square. The upper arrow points northeast and the lower arrow points southwest. It links a Sharḥ excerpt to its full passage and opens the two-page view on a Mushaf page. This distinction lets the reader tell whether an action changes the current panel or opens a different reading view.

The design decision covers the family and its state vocabulary. The finished site-wide implementation receives a separate review.

[Site-wide visual review and implemented state examples](soft-outline-review.md)

In a Sharḥ preview, group the full-screen link directly before the commentary title. Keep the bilingual title's Arabic counterpart right-aligned, with room to move to the next line at phone widths. [Heading placement and examples](soft-outline-review.md#sharḥ-preview-heading)


## Action rows without an overline

UX QA accepted stylesheet `client-BRw4Qtuv.css` and reader bundle `reader-CCxaKASZ.js` at 390 px and 1440 px. The compact row sits directly on the reading surface beneath the source context. A filled heart still identifies a liked report; counts remain beside their icons. The six social destinations in the Share chooser use spacing to separate them from the main actions.

| Component | Implemented appearance |
| --- | --- |
| Bukhari 1 | [Phone](evidence/item-actions/390-report.webp) · [Desktop](evidence/item-actions/1440-report.webp) · [Liked](evidence/item-actions/390-report-liked.webp) |
| Reflection voting and replies | [Phone](evidence/item-actions/390-reflection.webp) |
| Social destinations in the Share chooser | [Phone](evidence/item-actions/390-share.webp) · [Desktop](evidence/item-actions/1440-share.webp) |
| Full Sharḥ and Community profile actions | [Desktop commentary](evidence/item-actions/1440-sharh.webp) · [Phone profile](evidence/item-actions/390-community.webp) |

The browser measured a 0 px top border on the action rows in the home reminder, numbered report, reflection, Sharḥ preview, Hadith and History section readers, full Sharḥ, Quran reader, Tafsir, Community profile, and Share chooser at both widths. The report's buttons retained their 44 px targets and keyboard focus ring. Signed-in likes, reflections and relationships used local response fixtures.

## Body icon colors

Body icons use gray ink (`#5e6068`) on light reading surfaces. They use light gray (`#dedee4`) on dark surfaces, including book covers. Pointer hover adds pale Midnight (`#eaeaf5`) behind the enabled control. The dark gray glyph has 5.3:1 contrast on this fill. Keyboard focus keeps its own outline. The heart fills when liked, and the language eye crosses when its column is hidden. The letter next to each eye follows its ink color.

UX QA accepted this treatment at 390 px and 1440 px on `client-Ch0PYDdE.css`. Review covered Bukhari 1 and its Share dialog, Bukhari contents and §1.1, full Fatḥ al-Bārī on Bukhari 1, Quran contents, Mushaf page 42, the Community profile, and the MCP page’s dark panels. A signed-in local response fixture supplied the selected heart and follow states. Filtering the Hadith shelf for “Bukhari” verified that the al-Adab al-Mufrad directory row switches from light cover ink to dark gray on the white list surface. The portaled Print book range selector uses the same hover and gray chevron. With the dark theme attribute enabled, the tested eye retained dark gray ink on its light reader surface. A phone tap changed its visibility state and left the target transparent. Owner design approval is pending.

| Placement | Visual evidence |
| --- | --- |
| Hadith actions | [Phone hover](evidence/item-actions/gray-390-report-like-hover.webp) · [Desktop filled heart with keyboard focus](evidence/item-actions/gray-1440-report-like-focus.webp) |
| Language controls | [Desktop hover](evidence/item-actions/gray-1440-report-eye-hover.webp) · [Phone hidden English](evidence/item-actions/gray-390-report-eye-selected.webp) |
| Share and Community | [Share destinations](evidence/item-actions/gray-390-report-social-hover.webp) · [Profile hover](evidence/item-actions/gray-1440-community-follow-hover.webp) · [Following](evidence/item-actions/gray-390-community-follow-selected.webp) |
| Filtered book directory | [Phone search result](evidence/item-actions/gray-book-search.webp) |

# Interface typography and controls

The shared scale lives in [ux-foundations.css](../../../client/public/static/css/ux-foundations.css). Use the same role for the same information across Library, Community, Settings and the readers.

| Role | Size | Weight |
| --- | --- | --- |
| Page title | 1.72rem, 1.5rem on phones | 600 |
| Section title | 1.3rem | 500 |
| Navigation rail title | 1.12rem | 500 |
| Ordinary outline link | 14px | 300 |
| Current outline link | 14px | 500 |
| Chapter group or adjacent chapter | 0.9rem | 600 |
| Interface body in a UX panel | 15px | 400 |

Use light weight for supporting labels, bylines and unselected outline rows. Keep reading text at its existing language-specific size, line height and user-selected scale. The UI font stack provides Inter Display for Latin and Kitab for Arabic. Quran editions supply their own reading faces.

[BookHeadingRail](../../../client/src/features/reader/book-heading-rail.tsx) accepts the rail title, optional controls and the page’s links. The title, filter and first-level link text share a 0.7rem inset. Each nested outline level adds 0.6rem. The existing menu treatment provides the current, hover and keyboard-focus states and a 44px row target. Pages own their destinations, selection and responsive placement. Grouped catalog links and search checkboxes retain their respective controls.

[FilterSearch](../../../client/src/shared/filter-search.tsx) renders the filter field, icon and clear button. Supply a label, placeholder, value and change handler. Clearing a query restores focus to its input. [DialogHeading](../../../client/src/shared/dialog-heading.tsx) renders the title and close button for native dialogs and Bootstrap modal headers. The caller owns dismissal and focus restoration. Search can name its close action, and Community can provide an author heading and disable dismissal during a save.

## Layout and navigation

[BookPage](../../../client/src/features/reader/book-page.tsx) provides the existing contents, passage, detail, Mushaf and library layouts. Pass native main-element attributes through it so the reader's pagination, search scope and keyboard controls can find the active record. Settings and Search use the same responsive sidebar grid. Quran Study and bilingual search results use the same reading columns, stacking at widths below 768px. Community articles retain their reading column, author information and article outline.

[BookContentsHeading](../../../client/src/features/reader/book-contents-heading.tsx) renders a bilingual work title and optional size indicator. [AyahHero](../../../client/src/features/quran/ayah-hero.tsx) places Arabic and adjacent-ayah navigation on both Study and Translations. [SectionNavigation](../../../client/src/shared/section-navigation.tsx) generates desktop links and phone options from the same destinations for collections, Community and Settings.

## Controls and discussions

| Control | Shared behavior | Feature responsibility |
| --- | --- | --- |
| [IconButton](../../../client/src/shared/icon-button.tsx) | Accessible name, tooltip and icon in reading actions, reactions and audio controls | Action, pressed state, count and availability |
| [FormSwitch](../../../client/src/shared/form-switch.tsx) | Bootstrap switch input and associated label | Checked value, disabled state and persistence |
| [QuranNavigationTrigger](../../../client/src/features/quran/quran-navigation-trigger.tsx) | Opens the Quran drawer on the requested tab | Current juz, surah or page |
| [CoverField](../../../client/src/features/community/cover-field.tsx) | File selection, preview and removal in post and article editors | Draft, upload and save |
| [Discussion controls](../../../client/src/features/discussion/discussion.tsx) | Disclosure and count, author and reply rows, deleted state, composer, submit and cancel | Source ID, permissions, allowed actions and endpoint |

Use the [reader discussion](../../../client/src/features/discussion/reader-discussion.tsx) for a hadith, Quran passage, heading or commentary. Use the [Community discussion](../../../client/src/features/community/wall-discussion.tsx) for a wall item, post or Blog article. Both render the same entry and composer and order replies under their parents. The source supplies its citation, vote types, moderation permissions and deep links.

Reader and Community actions use the [account sign-in prompt](../../../client/src/features/account/sign-in-prompt.tsx) when a guest action requires authentication. Mudhakkir uses the [review notice](../../../client/src/features/memorization/review-notice.tsx) for starting a review and advancing after a grade.

Use [PagePending](../../../client/src/shared/page-pending.tsx) while waiting for the main page content. The masthead owns the delayed progress line. For in-page loading, errors and retry actions, use [FeedbackMessage](../../../client/src/shared/feedback-message.tsx) next to the affected content.

## Overflow actions

Place the horizontal ellipsis at the trailing edge of a section heading or entry header for secondary actions. In a reading action bar, use the toolbar variant for a 44 px trigger. Give each trigger a contextual accessible label such as “Tag actions”. Use links for destinations and buttons for commands.

Use the shared [OverflowMenu component](../../../client/src/shared/overflow-menu.tsx). It owns the trigger, panel placement, keyboard and pointer dismissal, and focus return when an action opens a dialog. Supply the actions as children so each feature controls its labels, permissions and disabled states.

```tsx
<OverflowMenu label="Tag actions">
  <button type="button" onClick={openRenameDialog}>Rename tag</button>
</OverflowMenu>
```

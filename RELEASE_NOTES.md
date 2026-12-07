# Reader release notes

## 2026-12-07 · Snappy production snapshot

The `snappy` tag marks commit `b336672`, verified on both the production API and reader. This release restores the December 6 afternoon code from `734063a`, including canonical Hadith browsing, and retains the consolidated production settings layout. MySQL pool options live under `mysql` and connection details under `mysql.connection`. Search batch size and timeout live under `search` and engine credentials under `search.meilisearch`.

### Live browsing observations

In Chrome, the heading appeared in 0.26 seconds on Mushaf page 2 and in 0.65 seconds on Mokhtasar tafsir at 33:11. Selecting **Next page** on the Mushaf brought up the page 3 heading in 0.88 seconds.

The canonical Hadith index heading appeared in 4.3 seconds and section 1.1 in 8.2 seconds. Once the section rendered, its bilingual **Headings** menu opened in 80 milliseconds with the current section highlighted.

Bukhari remained intermittent. Section 1.1 showed its heading in 0.46 seconds on one desktop visit and timed out on another. The contents page returned HTTP 503 after about a minute, and a phone-sized Chrome visit to section 1.1 showed the temporary-unavailability screen. These timings describe individual visits.

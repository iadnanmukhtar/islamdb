# Numbered history and Sirah passages

A numbered URL such as [Islamic History 475](http://127.0.0.1:3006/history:475) opens the chapter stream at the cited passage. It can be followed from a report card, reminder or topic link and entered directly. The reader sees the source title and its available languages, with the usual actions and surrounding chapter navigation. The reference can be copied or shared as a stable source citation.

[YQ Sirah 1](http://127.0.0.1:3006/yqsirah:1) is an English-only example with authored footnotes. [Ibn Hisham 275](http://127.0.0.1:3006/ibnhisham:275) is a chapter opening. [Islamic History 767](http://127.0.0.1:3006/history:767) belongs directly to chapter 2 between two sections.

[Shared card](../../../shared/hadith-card.md) · [Browser regressions](../../../../../client/tests/book-reader-parity.spec.ts)

Functional QA accepted direct and in-app entry on local build `C2NNsXgV` at phone and desktop widths. The later-page record 475 kept its citation on Forward and reload. A pre-existing YQ Sirah footnote fragment and the comments fragment opened their targets. Returning from the numbered Bukhari detail still restored its chapter card.

# Printing a book page or range

Open Headings in the chapter reader and select Print book. A passage’s Share dialog also offers Print. Print current page includes the active page’s numbered records. For a range, choose sections or chapters, then the first and last entries. The print view preserves each reference, title, source text and footnotes. Printing a whole mixed chapter follows its directly owned passages and sections in reading order.

[Ibn Hisham chapter 10](http://127.0.0.1:3006/ibnhisham/10) has two records. The chapter range includes passage 275 and then 276. Printing just the opening page includes 275.

[Print implementation](../../../../../client/src/features/hadith/book-print.tsx)

Functional QA checked the prepared printout on build `C2NNsXgV` at 390px and 1440px. The Ibn Hisham chapter range included 275 then 276 and their titles. Print current page on `/history/2?passage=767` included 767 and 768. A browser fixture intercepted the system print command after the print document was prepared.

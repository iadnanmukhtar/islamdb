# Heading filter and desktop contents index

Search chapters appears above the book controls on phone and in the contents rail on desktop. Typing filters chapter and nested titles and heading numbers. Matching descendants are shown under their chapter. A chapter title match includes its child headings. The desktop index narrows with the table. Outside a filter it tracks the chapter visible in the reading column.

The field stays focused and the input and wrapper reserve the space for Clear search even when empty. Clearing restores manual chapter expansion. Back from a filtered result restores the query, expansion and reading position. A delayed chapter search keeps the field available while results load. An unmatched query has its own empty message.

Functional QA expanded Bukhari chapter 1, searched for “revelation”, typed an unmatched string and cleared it. Clearing restored 103 rows. Local full-title search found 20 rows for “revelation”. The reference returned 14 because six further matches occurred beyond its abbreviated labels. YQ Sirah returned six rows for “Introducing”. On the final build the Bukhari and Islamic History inputs held their width and 32px height in both states, about 268.5px wide on phone and 259.3px on desktop.

[Filter, delayed results and browser history tests](../../../../../client/tests/book-browsing.spec.ts)

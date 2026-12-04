# Notebook Markdown sampler

First paragraph in English. Mixed script follows here: العَرَبِيَّةُ ۝٢٥٥.
This line follows a single newline.

Second paragraph after a blank line.


Third paragraph after an extra blank line. This longer paragraph checks wrapping, line height, and gutter alignment when the available width changes between a phone and a desktop reader.

## Heading two
### Heading three
#### Heading four
##### Heading five
###### Heading six

Setext level one
================

Setext level two
----------------

### Anchor target {#sample-anchor}

@[toc]

**Bold words** · _Ordinary emphasis_ · *Prophetic speech style* · ~~Removed words~~ · ==Highlighted words== · __Underlined words__ · ==**Combined emphasis**==.

**عريض** · _مائل_ · *لون الكلام* · ==مُظلَّل== · __خط عربي__ · __English وعربي__.

-# Secondary text in English والعربية.

Water H~2~O and exponent X^2^. Inline code `a + b`, embedded backtick ``a`b``, escaped \*asterisks\*, \#hash, \|\| and entities &amp; &lt; &copy;. Named emoji :joy: :tent: and literal ⛺.

> Quoted paragraph.
> Second quoted line.
>
> # Large quoted words
> > ### Nested quoted words
> > Smaller quotation with **bold**.
>
> - Quoted bullet
>   - Nested quoted bullet
>     - Third level
> 1. Quoted ordered item

> اقتباس عربي
> English translation on its own line.

> [!NOTE] Callout title
> Callout body with emphasis.

> [!TIP] Tip title
> Callout detail.

- Dash bullet
  - Indented bullet
    - Deep bullet
  - A second nested item
- A long bullet with enough text to wrap onto a second line at narrow widths and expose its hanging indent.
  Continuation of the same item.

* Star bullet

+ Plus bullet

3. Ordered from three
4. Next ordered item
   - Mixed nested bullet

1) Parenthesis marker
2) Second item

- [ ] Open task
- [x] Completed task

---

***

___

[Explicit link](/notebook "Notebook") · [Jump to anchor](#sample-anchor) · https://example.com · <https://example.org> · <sample@example.org>.

[Full reference][destination] · [destination][] · [destination].

[destination]: /notebook "Notebook reference"

[[Notebook Markdown sampler]] and [[Notebook Markdown sampler|Wiki alias]]. Plain reference in context: bukhari:1. Literal reference: `quran:1:1`.

![Notebook image](/icon192.png "Image with title")

[![Linked image](/icon192.png)](/notebook)

| Left cell | Center cell | Right cell |
| :--- | :---: | ---: |
| Alpha | Beta | Gamma |
| Escaped \| pipe | عربية | 123 |

Glossary term
: First definition
: Second definition

```json
{"sample": true, "count": 42}
```

~~~text
Literal **markers** and > quote
~~~

    Indented code block
    Second code line

## Mermaid diagrams

```mermaid
flowchart LR
  accTitle: Reading workflow
  A[Read] --> B[Compare sources]
  B --> C[Write a note]
```

العربية || Parallel English
## عنوان || Parallel heading
**عريض** || **Parallel bold**

A footnote marker[^1], repeated here[^1], and Arabic digits[^٢]. Inline annotation.^[Inline note body.] Compare the editions[^edition].

[^1]: First footnote detail in its authored location.

    Indented continuation paragraph.

A paragraph after the definition.

[^٢]: حاشية عربية.

[^edition]: This named footnote identifies the edition used for comparison.

<center>Centered line</center>

<details><summary>Disclosure summary</summary>Disclosure body.</details>

<p dir="rtl">اتجاه صريح</p>

<p dir="ltr">HTML line one<br>HTML line two</p>

<span style="color: #156080; background-color: #fff0be; font-weight: bold; font-style: italic; font-size: 1.1em; text-decoration: underline;">Styled span</span>

<p style="text-align: center">HTML aligned paragraph</p>

<u>HTML underline</u> · <i>HTML italic</i> · <mark>HTML highlight</mark> · <sub>sub</sub> · <sup>sup</sup> · <abbr title="Abbreviation">abbr</abbr> · <kbd>Enter</kbd> · <cite>citation</cite> · <ruby>字<rt>zì</rt></ruby>.

<table><tr><th colspan="2">Merged header</th></tr><tr><td rowspan="2">Merged cell</td><td>One</td></tr><tr><td>Two</td></tr></table>

<img src="/icon192.png" width="40" height="40" alt="Sized image">

%% Private single-line annotation %%

%%
Private multiline annotation.
Second private line.
%%

End of sampler.

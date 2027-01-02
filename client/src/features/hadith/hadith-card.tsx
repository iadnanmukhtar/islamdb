import { crumbSeparator, leafFirst } from "../reader/breadcrumbs";
import { CanonicalLocation, SourceLocation, sourceHeadingTitle } from "./canonical-location";
import { ActionMenu } from "../admin/action-menu";
import { RecordAction } from "../admin/record-action";
import { InlineText } from "../admin/inline-text";
import { ContentEditor, editorEnabled } from "../admin/content-editor";
import { For, Show, createSignal, type JSX } from "solid-js";
import { type Row } from "../../shared/data";
import { FormattedBody } from "../../shared/formatted-body";
import { plainMarkdownLine } from "../markdown-editor/markdown-tokens";
import { PassageField } from "../reader/passage-text";
import { ReadingActions } from "../reader/reading-actions";
import { HadithDetailLink } from "./hadith-detail-link";
import { LanguageColumns, type ColumnLanguage } from "./language-columns";
import { arabicHadithNumber } from "./hadith-number";
export function passageHasLanguage(item: Row, suffix: string) {
  return ["title", "chain", "body", "footnote", "note", "narrator"].some(field => item[field + suffix]?.trim()) ||
    !!item.hdithNarrator?.["name" + suffix];
}
export function HadithCard(p: {
  book: Row;
  item: Row;
  full?: boolean;
  embedded?: boolean;
  chapter?: boolean;
  sectionLanguage?: ColumnLanguage;
  linkedPassage?: boolean;
  similar?: boolean;
  similarParentId?: number;
  reminder?: boolean;
  contentsReminder?: boolean;
  grades?: Row[];
  also?: Row[];
  context?: Row[];
  canonicalBook?: Row;
}) {
  const [locationsOpen, setLocationsOpen] = createSignal(false);
  const [footnoteOpen, setFootnoteOpen] = createSignal(false);
  const [noteOpen, setNoteOpen] = createSignal(false);
  const [only, setOnly] = createSignal<ColumnLanguage>();
  const language = () => p.chapter ? p.sectionLanguage : only();
  const en = () => language() !== "ar" || (p.chapter && !available("")),
    ar = () => language() !== "en" || (p.chapter && !available("_en"));
  const r = () => p.item,
    num = () => String(r().displayNumber ?? r().num),
    ref = () => p.book.alias + ":" + num(),
    url = () => "/" + ref();
  const showRuling = () => p.reminder || p.full || p.similar;
  const historyBook = () => p.book.type === "sirah";
  const compactChapter = () => p.chapter && !historyBook();
  const bookReading = () => p.chapter || p.contentsReminder;
  const available = (suffix: string) =>
    !bookReading() || passageHasLanguage(r(), suffix);
  const showEnglish = () => en() && (available("_en") || !available(""));
  const bilingual = () => available("_en") && available("");
  const inlineRuling = () => showRuling() || p.chapter;
  const alsoIn = (): Row[] =>
    inlineRuling() && r().books
      ? String(r().books)
          .split(/[{}\s]+/)
          .filter(Boolean)
          .map((alias) => ({ alias }))
      : p.also || r().virtualReferences || [];
  function column(arabic: boolean, toolbar?: () => JSX.Element) {
    const suffix = arabic ? "" : "_en",
      lang = arabic ? "ar" : "en";
    const collectionLabel = () => arabic
      ? (p.book.shortName || p.book.alias) + ":" + arabicHadithNumber(num())
      : ref();
    const sourceReference = () => (p.chapter || p.full) && r().virtualId && r().sourceAlias
      ? r().sourceAlias + ":" + r().num
      : undefined;
    const noteContent = () => (
      <PassageField row={r()} field={"note"+suffix} preserveLines={p.chapter}
        prefix={p.chapter ? `${r().virtualId ? "virtual" : "hadith"}-${r().virtualId || r().id}-${lang}-note` : "note-" + (r().virtualId || r().id) + lang} />
    );
    const editorialNote = () => r().virtualId || r()["note" + suffix]?.trim()
      ? <InlineText block kind={r().virtualId ? "virtual" : "item"} id={r().virtualId || r().id} field={"note"+suffix}>{noteContent()}</InlineText>
      : null;
    const disclosure = (label: string, preview: string, open: () => boolean, toggle: (value: boolean) => void, content: () => JSX.Element) => (
      <details class="hadith-disclosure" open={open()} onToggle={event => toggle(event.currentTarget.open)}>
        <summary aria-label={label}>
          <span class="virtual-note-preview" aria-hidden="true">{preview}</span>
        </summary>
        {content()}
      </details>
    );
    const previewLine = (text: string) => plainMarkdownLine(text.trim().split(/\r?\n/, 1)[0]);
    const collapsibleNote = () => disclosure(
      arabic ? "ملاحظة" : "Note",
      previewLine(r()["note" + suffix]),
      noteOpen, setNoteOpen, editorialNote,
    );
    const hasSource = () => p.context?.length && !(p.context[0].topic && r().canonicalPath?.length);
    const headings = () => leafFirst(p.context);
    const otherBooks = () => arabic ? [] : alsoIn();
    const locationPreview = () => {
      const label = (h: Row) => h["title" + suffix];
      const source = hasSource() ? headings().map(h => sourceHeadingTitle(h, arabic)) : [];
      const canonical = leafFirst<Row>(r().canonicalPath).map(label).filter(Boolean);
      const sameLeaf = source.length && source[0].toLowerCase() === canonical[0]?.toLowerCase();
      return [
        !sameLeaf && hasSource() && (source.join(crumbSeparator) || p.book["name" + suffix] || p.book.alias),
        canonical.join(crumbSeparator),
        otherBooks().length && "also in: " + otherBooks().map(b => b.alias).join(" "),
      ].filter(Boolean).join(" · ");
    };
    const locations = () => (
      <>
        <Show when={hasSource()}>
          <SourceLocation class="reminder-context" book={p.book} arabic={arabic} shorten={p.reminder || p.full}
            showBook={!historyBook()} headings={headings()} />
        </Show>
        <CanonicalLocation path={r().canonicalPath} book={p.canonicalBook || p.book} arabic={arabic} />
        <Show when={otherBooks().length}>
          <small>
            also in:{" "}
            <For each={otherBooks()}>
              {(b) => (
                <>
                  <a
                    href={
                      inlineRuling()
                        ? "/" + b.alias
                        : "/" + b.alias + ":" + b.num
                    }
                  >
                    {b.alias}
                  </a>{" "}
                </>
              )}
            </For>
          </small>
        </Show>
      </>
    );
    const sourceNote = () => r()["footnote" + suffix];
    const plainChapterNote = () => compactChapter() && sourceNote()?.trim()
      && !/\[\^|\^\[/.test(sourceNote());
    const editNotes = () => editorEnabled("item", r().id);
    const prefix = () => (p.chapter && historyBook() ? "sirah-" : "hadith-") + (r().virtualId || r().id) + "-" + lang;
    // The API renders linked definitions with the body so their anchors match.
    const linkedFragments = () => {
      if (!(compactChapter() || editNotes()) || !/^ {0,3}\[\^[^\]]+\]:/m.test(sourceNote() || "")) return;
      const rendered = r().rendered?.["body" + suffix] as string | undefined;
      const boundary = rendered?.indexOf('<hr class="footnotes-sep"') ?? -1;
      if (rendered && boundary >= 0)
        return { body: rendered.slice(0, boundary), notes: rendered.slice(boundary) };
    };
    const collapseFootnote = () => plainChapterNote() || (compactChapter() && linkedFragments());
    const separateNote = () => collapseFootnote() || editNotes();
    const footnoteContent = () => (
      <InlineText block kind="item" id={r().id} field={"footnote"+suffix}>
        <Show when={linkedFragments()} fallback={
          <Show when={sourceNote() && !r().rendered?.["footnote"+suffix] && /^ {0,3}\[\^[^\]]+\]:/m.test(sourceNote())}
            fallback={<PassageField row={r()} field={"footnote"+suffix} prefix={"footnote-" + r().id + lang} preserveLines />}>
            {sourceNote()}
          </Show>
        }>
          {parts => <FormattedBody rendered={parts().notes} prefix={prefix()} lang={lang} />}
        </Show>
      </InlineText>
    );
    const body = () => r()["body" + suffix],
      chain = () =>
        p.full || historyBook()
          ? r()["chain" + suffix]
          : r().hdithNarrator?.["name" + suffix] ||
            r()["narrator" + suffix] ||
            (p.chapter && r()["chain" + suffix]) || "";
    return (
      <section lang={lang} dir={arabic ? "rtl" : "ltr"}>
        <div class="hadith-narrator">
          <Show when={!arabic && p.similar && r().similarity != null}>
            <i class={"hadith-similarity bi bi-reception-" + Math.round((Number(r().similarity) - 0.5) * 8)} aria-label="Similarity rating" />{" "}
          </Show>
          <Show when={sourceReference()}>
            <span class="hadith-virtual-reference">({collectionLabel()})</span>{" "}
          </Show>
          <a href={sourceReference() && r().sourceAlias !== "misc" ? "/" + sourceReference() : url()} title={p.chapter ? r()["title" + suffix] || body() || chain() : undefined}>
            {sourceReference()
              ? arabic ? (r().sourceShortName || r().sourceAlias) + ":" + arabicHadithNumber(String(r().num)) : sourceReference()
              : collectionLabel()}
          </a>{" "}
          <Show when={!arabic && (!p.full || p.embedded) && !historyBook()}>
            <HadithDetailLink href={url()} />{" "}
          </Show>
          <Show when={chain()}>–{" "}
            <Show when={p.full || historyBook() || chain() === r()["chain"+suffix]} fallback={chain()}>
              <InlineText kind="item" id={r().id} field={"chain"+suffix}>
                <Show when={r().rendered?.["chain"+suffix]} fallback={chain()}>
                  <PassageField row={r()} field={"chain"+suffix} />
                </Show>
              </InlineText>
            </Show>
          </Show>
        </div>
        <InlineText block kind="item" id={r().id} field={"body"+suffix}>
          <Show when={linkedFragments()} fallback={
            <PassageField row={r()} field={"body"+suffix} noteField={separateNote() ? undefined : "footnote"+suffix}
              history={p.chapter && historyBook()} preserveLines={p.chapter} prefix={prefix()} />
          }>
            {parts => <FormattedBody rendered={parts().body} prefix={prefix()} lang={lang} />}
          </Show>
        </InlineText>
        <Show when={separateNote()}>
          <footer class="footnote" classList={{ "chapter-source-footnote": p.chapter }} lang={lang} title="Ḥadīth Footnote">
            <Show when={collapseFootnote()} fallback={footnoteContent()}>
              {disclosure(
                arabic ? "حاشية" : "Footnote",
                previewLine(sourceNote().trim().replace(/^\[\^[^\]]+\]:\s*/, "")),
                footnoteOpen, setFootnoteOpen, footnoteContent,
              )}
            </Show>
          </footer>
        </Show>
        <Show when={p.chapter} fallback={
          <Show when={p.full && !p.embedded && r()["note" + suffix]?.trim()} fallback={
            <Show when={r()["note" + suffix]?.trim() || r().virtualId}>
              <div class="hadith-editorial-note">{editorialNote()}</div>
            </Show>
          }>
            <footer class="footnote hadith-virtual-note" lang={lang}>{collapsibleNote()}</footer>
          </Show>
        }>
          <Show when={r()["note" + suffix]?.trim()}>
            <aside class="hadith-virtual-note" lang={lang}>{collapsibleNote()}</aside>
          </Show>
        </Show>
        <div class="hadith-card-footer">
          <Show when={!p.embedded && !compactChapter()}><small class="hadith-classification">
            {[
              r().hdithClassification?.attribution,
              ...(r().hdithClassification?.chainCategories || []),
            ]
              .filter(Boolean)
              .map((v) => v["title" + suffix])
              .join(" · ")}
          </small></Show>
          <For each={p.grades || r().primaryGrades}>
            {(g) => (
              <small class="hadith-grade">
                <Show when={inlineRuling() && r().legacyGradeColor}>
                  <i
                    class="reminder-grade-dot"
                    style={{ background: r().legacyGradeColor }}
                  />
                </Show>
                {g["grade" + suffix]}{" "}
                <Show when={g["grader" + suffix] || g["shortName" + suffix]}>
                  {(name) => inlineRuling()
                    ? <>(<span class="hadith-grader">{name()}</span>)</>
                    : name()}
                </Show>
              </small>
            )}
          </For>
          <Show when={compactChapter()} fallback={locations()}>
            <Show when={locationPreview()}>
              <div class="hadith-locations">
                {disclosure(arabic ? "المواضع" : "Locations", locationPreview(), locationsOpen, setLocationsOpen, locations)}
              </div>
            </Show>
          </Show>
          {toolbar?.()}
        </div>
      </section>
    );
  }
  function passage(toolbar?: () => JSX.Element) {
    return (
      <div class="passage-columns">
        <Show when={showEnglish()}>{column(false, toolbar)}</Show>
        <Show when={available("") && ar()}>{column(true, bookReading() && (!available("_en") || !en()) ? toolbar : undefined)}</Show>
      </div>
    );
  }
  const hasEnglishTitle = () => r().title_en && en();
  const hasArabicTitle = () => (showRuling() || p.chapter) && ar() && r().title;
  const physicalBook = () => !p.similar && p.book.type === "hadith" && !Number(p.book.virtual);
  const adminActions = (edge = false) => (
      <ActionMenu label="Passage actions" edge={edge}>
      <ContentEditor kind="item" id={r().id} label={historyBook() ? "passage" : r().virtualId ? "source hadith" : "hadith"}/>
      <ContentEditor kind="virtual" id={r().virtualId}/>
      <ContentEditor kind="virtual" id={r().virtualId} action="hadith_virtual.num" icon="list-ol" actionLabel="Collection numbering" options={physicalBook() ? undefined : ["hadith_virtual.num","hadith_virtual.num0"]}/>
      <ContentEditor kind="virtual" id={r().virtualId} icon="arrow-repeat" actionLabel="Replace source hadith" action="hadith_virtual.replace_selected"/>
      <Show when={physicalBook()}>
        <ContentEditor kind="item" id={r().virtualId || r().id} insertAfter={r().virtualId ? "virtual" : "item"}
          icon="plus" actionLabel="Insert original hadith"/>
      </Show>
      <Show when={r().virtualId || physicalBook()}>
        <ContentEditor kind={r().virtualId ? "virtual" : "item"} id={r().virtualId || r().id}
          icon={physicalBook() ? "link-45deg" : "plus"} actionLabel={physicalBook() ? "Link existing hadith" : "Insert hadith after this entry"}
          action={r().virtualId ? "hadith_virtual.add_selected" : "hadith_virtual.add_after_item"}/>
      </Show>
      <Show when={r().virtualId && String(r().virtualReference).startsWith("misc:" + p.book.alias + "-")}>
        <ContentEditor kind="virtual" id={r().virtualId} icon="signpost-split" actionLabel="Replace and delete placeholder" action="hadith_virtual.replace_delete"/>
      </Show>
      <RecordAction kind="virtual" id={r().virtualId} op="hadith_virtual.del" removedFallback={p.full ? "/" + encodeURIComponent(p.book.alias) : undefined} icon="trash" label="Remove virtual entry"/>
      <Show when={p.similarParentId}>
        <RecordAction kind="item" id={p.similarParentId} reference={r().internal_ref} referenceId={r().id}
          op={r().similarCandidate ? "hadiths_sim.add" : "hadiths_sim.demote"}
          icon={r().similarCandidate ? "check" : "chevron-down"}
          label={r().similarCandidate ? "Mark as similar" : "Mark as candidate"}/>
        <RecordAction kind="item" id={p.similarParentId} reference={r().internal_ref} referenceId={r().id} op="hadiths_sim.del" icon="trash" label="Remove association"/>
      </Show>
      <Show when={!p.similar && !historyBook()}>
        <ContentEditor kind="item" id={r().id} action="hdith_metadata.narrator" icon="person" actionLabel="Primary narrator"/>
        <ContentEditor kind="item" id={r().id} action="hdith_metadata.attribution_id" icon="tags" actionLabel="Classify hadith" options={["hdith_metadata.attribution_id","hdith_metadata.chain_type"]}/>
        <RecordAction kind="item" id={r().id} op="hadith.revise" icon="pencil" label="Revise Arabic and English"/>
        <ContentEditor kind="item" id={r().id} action="hadiths_sim.add" icon="link-45deg" actionLabel="Add similar hadith"/>
        <RecordAction kind="item" id={r().id} op="hadith.similar" icon="search" label="Find similar hadiths"/>
      </Show>
      <Show when={!p.similar && !r().virtualId}>
        <ContentEditor kind="item" id={r().id} action="hadith.num" icon="list-ol" actionLabel="Reference number"/>
        <ContentEditor kind="item" id={r().id} action="hadith.verified" icon="check" actionLabel="Verification"/>
        <ContentEditor kind="item" id={r().id} action="hadith.highlight" icon="clock" actionLabel="Highlight date"/>
        <ContentEditor kind="item" id={r().id} action="hadith.tocId" icon="list-nested" actionLabel="Assign source heading"/>
        <RecordAction kind="item" id={r().id} op="hadith.delete" confirmation={"Permanently delete " + ref() + " and its attached grades, narrators, and explanations?"} icon="trash" label="Delete source passage" removedFallback={p.full ? "/" + encodeURIComponent(p.book.alias) : undefined}/>
      </Show>
      <Show when={p.chapter && !p.book.virtual && !r().virtualId}>
        <RecordAction kind="item" id={r().id} op="hadith.moveup" icon="chevron-up" label="Move passage up"/>
        <RecordAction kind="item" id={r().id} op="hadith.movedn" icon="chevron-down" label="Move passage down"/>
      </Show>
      </ActionMenu>
  );
  return (
    <article
      id={p.chapter ? (p.canonicalBook ? ref() : num()).replace(/:/g, "-") : undefined}
      data-similar-pair={p.similarParentId ? p.similarParentId + "-" + r().id : undefined}
      data-reading-heading={p.chapter ? r().canonicalHeadingId : undefined}
      class="hadith-record"
      classList={{
        "reminder-record": p.reminder,
        "hadith-reading-record": showRuling(),
        "hadith-source-record": p.full,
        "hadith-similar-record": p.similar,
      }}
    >
      <Show when={!hasEnglishTitle() && !hasArabicTitle()}>{adminActions(true)}</Show>
      <Show when={!p.chapter && bilingual()}>
        <LanguageColumns label={historyBook() ? "Passage text languages" : "Hadith text languages"} only={only()} onChange={setOnly} />
      </Show>
      <Show when={hasEnglishTitle()}>
        <h2><InlineText kind="item" id={r().id} field="title_en">{r().title_en}</InlineText> {adminActions()}</h2>
      </Show>
      <Show when={hasArabicTitle()}>
        <h2 lang="ar" dir="rtl">
          <InlineText kind="item" id={r().id} field="title">{r().title}</InlineText> <Show when={!hasEnglishTitle()}>{adminActions()}</Show>
        </h2>
      </Show>
      <Show when={!p.similar} fallback={passage()}>
        <ReadingActions
          detailHref={!historyBook() && !p.full && showEnglish() ? url() : undefined}
          chapter={p.chapter}
          linkedPassage={p.linkedPassage}
          item={r()}
          book={p.book}
          full={p.full}
          embedded={p.embedded}
          reminder={p.reminder}
          context={p.context}
          contentsReminder={p.contentsReminder}
          renderPassage={passage}
        />
      </Show>
    </article>
  );
}

import { For, Show } from "solid-js";
import type { Row } from "../../shared/data";
import { editorEnabled } from "../admin/content-editor";
import { InlineText } from "../admin/inline-text";
import { LanguageColumns, type ColumnLanguage } from "../hadith/language-columns";
import { keepIntroductionPosition } from "./introduction-position";
import { PassageField } from "./passage-text";

export function IntroductionColumns(p: {
  row: Row;
  language?: ColumnLanguage;
  onLanguageChange: (language?: ColumnLanguage) => void;
}) {
  const id = () => "introduction-columns-" + p.row.id;
  const bilingual = () => !!p.row.intro_en?.trim() && !!p.row.intro?.trim();
  let columns!: HTMLDivElement;
  return <>
    <Show when={bilingual()}>
      <LanguageColumns keepLastVisible label="Section text languages" controls={id()}
        only={p.language} onChange={language => keepIntroductionPosition(columns, () => p.onLanguageChange(language))} />
    </Show>
    <div ref={columns} class="passage-columns" id={id()}>
      <For each={["en", "ar"] as const}>{lang => {
        const field = lang === "en" ? "intro_en" : "intro";
        return <Show when={p.row[field]?.trim() || editorEnabled("heading", p.row.id)}>
          <section lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}
            hidden={bilingual() && !!p.language && p.language !== lang}>
            <InlineText block kind="heading" id={p.row.id} field={field}>
              <PassageField row={p.row} field={field} />
            </InlineText>
          </section>
        </Show>;
      }}</For>
    </div>
  </>;
}

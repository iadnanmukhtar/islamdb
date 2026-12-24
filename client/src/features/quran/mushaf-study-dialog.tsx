import { createSignal, onMount, Show, Suspense } from "solid-js";
import { ayahWords, MushafVerse } from "./study-reading";
import { readerResource } from "../admin/reader-refresh";
import { loadStudy, studyAddress } from "./quran-study-data";
import { StudyHero } from "./study-hero";
import { studyHeroLinkHandler } from "./study-hero-navigation";
import { json, type Row } from "../../shared/data";
import { createMushafText, wordRef, type MushafSheet } from "./mushaf-text";

type SheetText = ReturnType<typeof createMushafText>;

async function studySheet(path: string, sheet: MushafSheet) {
  const { surah, start } = studyAddress(path)!;
  const ref = surah + ":" + start;
  if (sheet.words.some(w => wordRef(w) === ref)) return undefined;
  const { page } = await json(`/reader/quran/page-for-ref/${surah}/${start}`);
  const [other] = await json("/reader/quran/page-batch/" + page);
  if (!other?.words.some((w: Row) => wordRef(w) === ref)) throw Error("Missing Mushaf ayah");
  return other as MushafSheet;
}

export function MushafStudyDialog(p: { sheet: MushafSheet; text: SheetText; path: string; alias: string; onClose: () => void }) {
  const state = p.text.state;
  let dialog!: HTMLDialogElement;
  const openQiraat = createSignal(false);
  const [path, setPath] = createSignal(p.path);
  const [page, { refetch }] = readerResource(
    () => [path(), p.alias] as const,
    ([url, alias]) => Promise.all([loadStudy(url, alias), studySheet(url, p.sheet)]).catch(() => undefined),
  );
  onMount(() => dialog.showModal());
  const close = () => dialog.close();
  const navigate = studyHeroLinkHandler(url => {
    dialog.scrollTop = 0;
    setPath(url);
  });

  return (
    <dialog ref={dialog} class="ui-dialog mushaf-study quran-study-passage"
      aria-label="Ayah study" dir="ltr" onClose={p.onClose}
      onClick={event => {
        if ((event.target as Element).closest(".quran-study-hero-navigation")) navigate(event);
      }}>
      <Suspense fallback={<p role="status">Loading ayah… <button onClick={close}>Close</button></p>}>
        <Show when={page()} keyed fallback={
          <p role="alert">Could not load ayah. <button onClick={() => refetch()}>Retry</button> <button onClick={close}>Close</button></p>
        }>
          {([data, sheet]) => {
            const text = sheet ? createMushafText(sheet, state) : p.text;
            return <StudyHero page={data} alias={p.alias} onClose={close} openQiraat={openQiraat}
              renderVerse={(verse, select) => <MushafVerse verse={verse} text={text} field={state.field()}
                words={ayahWords(text, verse.num)} select={select} />} />;
          }}
        </Show>
      </Suspense>
    </dialog>
  );
}

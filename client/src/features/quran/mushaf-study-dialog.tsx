import { createSignal, onMount, Show, Suspense } from "solid-js";
import { readerResource } from "../admin/reader-refresh";
import { loadStudy } from "./quran-study-data";
import { StudyHero } from "./study-hero";
import { studyHeroLinkHandler } from "./study-hero-navigation";

export function MushafStudyDialog(p: { path: string; alias: string; onClose: () => void }) {
  let dialog!: HTMLDialogElement;
  const [path, setPath] = createSignal(p.path);
  const [page, { refetch }] = readerResource(
    () => [path(), p.alias] as const,
    ([url, alias]) => loadStudy(url, alias).catch(() => undefined),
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
          {data => <StudyHero page={data} alias={p.alias} onClose={close}/>}
        </Show>
      </Suspense>
    </dialog>
  );
}

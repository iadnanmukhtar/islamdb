import { createSignal, lazy, Show, Suspense } from "solid-js";
import { Portal } from "solid-js/web";
import { Icon } from "../../shared/icon";
import type { Row } from "../../shared/data";
import type { StudyPage } from "../quran/quran-study-data";
import { useActionMenu } from "./action-menu";

const Organizer = lazy(() => import("./passage-organizer"));

// Rendered inside the admin-only Study menus. Keep the editor and its CSS
// out of the regular reader until an editor actually opens it.
export function OrganizePassages(p: { page: StudyPage; heading?: Row }) {
  const closeMenu = useActionMenu();
  const [open, setOpen] = createSignal(false);
  return <>
    <button class="content-editor-trigger" type="button" onClick={() => {
      closeMenu?.();
      setOpen(true);
    }}><Icon name="diagram-3"/><span>Organize passages</span></button>
    <Show when={open()}>
      <Portal>
        <Suspense fallback={<span role="status">Loading passages…</span>}>
          <Organizer page={p.page} focus={p.heading && String(p.heading.id)} close={() => setOpen(false)}/>
        </Suspense>
      </Portal>
    </Show>
  </>;
}

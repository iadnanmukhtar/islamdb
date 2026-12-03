import { createEffect, onCleanup } from "solid-js";
import { json, type Row } from "../../shared/data";

export function followMushafAudio(
  reference: () => string,
  visibleSheets: () => Row[],
  follow: (page: number, reference: string) => void,
) {
  createEffect(() => {
    const key = reference();
    if (!key) return;
    const sheet = visibleSheets().find(sheet =>
      sheet.words.some((word: Row) => word.surah + ":" + word.ayah === key),
    );
    if (sheet) {
      follow(Number(sheet.page), key);
      return;
    }
    let current = true;
    onCleanup(() => { current = false; });
    void json("/reader/quran/page-for-ref/" + key.replace(":", "/")).then(result => {
      if (current && result.page) follow(Number(result.page), key);
    }).catch(() => {});
  });
}
